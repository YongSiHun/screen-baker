import { before, after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { browser } from './browser-helper.mjs';
let b;
let server;
const origin = 'http://127.0.0.1:5189';
const fixture = await readFile(
  new URL('./fixtures/design/layout.html', import.meta.url),
  'utf8',
);
const malicious = await readFile(
  new URL('./fixtures/design/malicious.html', import.meta.url),
  'utf8',
);
const run = (body) => b.evaluate(`(async()=>{${body}})()`);
const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));
async function until(expression) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const isAwaitBEvaluateExpression1 = await b.evaluate(expression);

    if (isAwaitBEvaluateExpression1) {
      return;
    }

    await wait(100);
  }

  throw new Error('Timed out waiting for: ' + expression);
}

before(async () => {
  server = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--configLoader',
      'runner',
      '--host',
      '127.0.0.1',
      '--port',
      '5189',
      '--strictPort',
    ],
    {
      env: { ...process.env, VITE_DISABLE_WATCH: 'true' },
      stdio: 'ignore',
      windowsHide: true,
    },
  );

  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const isAwaitFetchOriginOk2 = (await fetch(origin)).ok;

      if (isAwaitFetchOriginOk2) {
        break;
      }
    } catch {
      /* server startup */
    }

    await wait(100);
  }

  b = await browser();
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', { url: origin + '/design' });
  await until(`!!document.querySelector('.design-welcome')`);
  await run(`
    const {DesignSession}=await import('/src/features/design-editor/services/session.ts');
    const model=await import('/src/features/design-editor/services/document.ts');
    window.model=model; window.session=new DesignSession(()=>{});
    const result=session.open(${JSON.stringify(fixture)},'fixture.html');
    const frame=document.createElement('iframe'); frame.sandbox='allow-same-origin'; frame.width='1440';frame.height='900'; frame.srcdoc=result.html;
    await new Promise(resolve=>{frame.onload=resolve;document.body.append(frame)});
    session.attach(frame.contentDocument);window.frame=frame;
    window.scope={scope:'element',className:'',responsive:false,width:1440};
    window.id=()=>model.nodeId(session.document.querySelector('#first'));
    window.color=(selector)=>session.document.defaultView.getComputedStyle(session.document.querySelector(selector)).color;
  `);
});
after(async () => {
  await b?.close();
  server?.kill();
});
describe('real browser HTML design editing', () => {
  it('keeps nested DOM, flex, grid, pseudo elements, SVG and embedded images', async () => {
    const result = await run(
      `const d=session.document;return {count:model.layers(d).length,unit:d.querySelector('style').textContent.includes('12rem'),flex:d.defaultView.getComputedStyle(d.querySelector('.row')).display,grid:d.defaultView.getComputedStyle(d.querySelector('.grid')).display,pseudo:d.defaultView.getComputedStyle(d.querySelector('.card'),'::before').content,svg:!!d.querySelector('svg circle'),image:d.querySelector('img').complete};`,
    );
    assert.ok(result.count > 15);
    assert.equal(result.unit, true);
    assert.equal(result.flex, 'flex');
    assert.equal(result.grid, 'grid');
    assert.equal(result.pseudo, '"•"');
    assert.equal(result.svg, true);
    assert.equal(result.image, true);
  });
  it('separates individual and class styles, including original important inline CSS', async () => {
    const individual = await run(
      `session.style([id()],'color','red',scope);return [color('#first'),color('#second')];`,
    );
    assert.deepEqual(individual, ['rgb(255, 0, 0)', 'rgb(0, 128, 0)']);
    const shared = await run(
      `session.reset();session.style([id()],'color','purple',{...scope,scope:'class',className:'card'});return [color('#first'),color('#second')];`,
    );
    assert.deepEqual(shared, ['rgb(128, 0, 128)', 'rgb(128, 0, 128)']);
  });
  it('groups continuous edits and restores document snapshots using undo and redo', async () => {
    const result = await run(
      `session.reset();const before=session.past.length;session.begin();session.style([id()],'width','15rem',scope);session.style([id()],'width','18rem',scope);session.end();const grouped=session.past.length-before;session.undo();const undone=session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).width;session.redo();return {grouped,undone,redone:session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).width};`,
    );
    assert.equal(result.grouped, 1);
    assert.equal(result.undone, '192px');
    assert.equal(result.redone, '288px');
  });
  it('preserves child markup during direct text editing', async () => {
    const result = await run(
      `session.reset();const p=session.document.querySelector('p');session.text(model.nodeId(p),'Changed ');const inputId=session.add('input');session.text(inputId,'Entered text');return {text:p.textContent,child:p.querySelector('strong')?.textContent,input:model.elementById(session.document,inputId).value};`,
    );
    assert.equal(result.child, 'nested');
    assert.equal(result.input, 'Entered text');
    assert.match(result.text, /Changed/);
  });
  it('duplicates and pastes edited styling with fresh internal identifiers', async () => {
    const result = await run(
      `session.reset();session.style([id()],'background-color','red',scope);const [duplicate]=session.duplicate([id()]);const clone=model.elementById(session.document,duplicate);session.copy([id()]);const [pasted]=session.paste(model.nodeId(session.document.querySelector('main')));const paste=model.elementById(session.document,pasted);return {fresh:duplicate!==id()&&pasted!==duplicate,clone:session.document.defaultView.getComputedStyle(clone).backgroundColor,paste:session.document.defaultView.getComputedStyle(paste).backgroundColor};`,
    );
    assert.equal(result.fresh, true);
    assert.equal(result.clone, 'rgb(255, 0, 0)');
    assert.equal(result.paste, 'rgb(255, 0, 0)');
  });
  it('adds, reparents, reorders, removes and undoes structural changes', async () => {
    const result = await run(
      `session.reset();const added=session.add('button');session.reparent([added],id());const node=model.elementById(session.document,added);const parent=node.parentElement.id;session.reorder([added],-1);const first=node.parentElement.firstElementChild===node;session.remove([added]);const removed=!model.elementById(session.document,added);session.undo();return {parent,first,removed,restored:!!model.elementById(session.document,added)};`,
    );
    assert.deepEqual(result, {
      parent: 'first',
      first: false,
      removed: true,
      restored: true,
    });
  });
  it('updates variables and keeps existing responsive media rules', async () => {
    const result = await run(
      `session.reset();session.variable('--brand','#ff0000');const themed=color('#first');frame.width='375';await new Promise(r=>setTimeout(r,80));session.style([id()],'width','80%',{...scope,responsive:true,width:375});session.style([id()],'width','20rem',scope);const mobile=session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).width;const media=model.responsiveMedia(session.document,375);frame.width='1440';await new Promise(r=>setTimeout(r,80));const desktop=session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).width;return {themed,mobile,desktop,media};`,
    );
    assert.equal(result.themed, 'rgb(255, 0, 0)');
    assert.notEqual(result.mobile, '320px');
    assert.equal(result.desktop, '320px');
    assert.equal(result.media, '(max-width: 600px)');
  });
  it('exports standalone HTML, removes editor attributes and reimports edited styles', async () => {
    const result = await run(
      `session.reset();session.style([id()],'border-radius','2rem',scope);const output=session.html();const parser=await import('/src/features/design-editor/services/security.ts');const sanitized=parser.parseHtml(output);const next=document.createElement('iframe');next.sandbox='allow-same-origin';next.srcdoc=sanitized.html;await new Promise(resolve=>{next.onload=resolve;document.body.append(next)});const radius=next.contentWindow.getComputedStyle(next.contentDocument.querySelector('#first')).borderRadius;next.remove();return {clean:!output.includes('data-sb-'),responsive:output.includes('@media'),embedded:output.includes('data:image/png'),radius};`,
    );
    assert.deepEqual(result, {
      clean: true,
      responsive: true,
      embedded: true,
      radius: '32px',
    });
  });
  it('produces PNG and JPEG images with requested dimensions and transparency', async () => {
    const result = await run(
      `session.reset();const {rasterize}=await import('/src/features/design-editor/services/export.ts');const options={format:'png',full:false,scale:2,transparent:true,quality:.8,width:375,height:240};frame.width='375';session.document.body.style.background='transparent';const png=await rasterize(session.document,options);const jpeg=await rasterize(session.document,{...options,format:'jpeg',scale:1});const p=await createImageBitmap(png);const j=await createImageBitmap(jpeg);const canvas=new OffscreenCanvas(p.width,p.height);const ctx=canvas.getContext('2d');ctx.drawImage(p,0,0);const alpha=ctx.getImageData(p.width-1,p.height-1,1,1).data[3];const result={png:png.type,jpeg:jpeg.type,pngWidth:p.width,pngHeight:p.height,jpegWidth:j.width,size:png.size,alpha};p.close();j.close();frame.width='1440';return result;`,
    );
    assert.equal(result.png, 'image/png');
    assert.equal(result.jpeg, 'image/jpeg');
    assert.equal(result.pngWidth, 750);
    assert.equal(result.pngHeight, 480);
    assert.equal(result.jpegWidth, 375);
    assert.ok(result.size > 1000);
    assert.equal(result.alpha, 0);
  });
  it('blocks hostile scripts, SVG handlers, navigation and resource loading', async () => {
    const result = await run(
      `window.__designAttack=false;const {parseHtml}=await import('/src/features/design-editor/services/security.ts');const sanitized=parseHtml(${JSON.stringify(malicious)});const hostile=document.createElement('iframe');hostile.sandbox='allow-same-origin';hostile.srcdoc=sanitized.html;await new Promise(resolve=>{hostile.onload=resolve;document.body.append(hostile)});await new Promise(r=>setTimeout(r,150));const d=hostile.contentDocument;const result={attack:window.__designAttack,banned:d.querySelectorAll('script,iframe,object,embed,link,base,foreignObject').length,handler:d.querySelectorAll('[onload],[onerror],[srcset],[action],[formaction]').length,html:sanitized.html,warnings:sanitized.warnings.length};hostile.remove();return result;`,
    );
    assert.equal(result.attack, false);
    assert.equal(result.banned, 0);
    assert.equal(result.handler, 0);
    assert.ok(result.warnings > 0);
    assert.ok(!result.html.includes('https://design-attacker.invalid'));
    const requests = b.events.filter(
      (event) =>
        event.method === 'Network.requestWillBeSent' &&
        event.params.request.url.includes('design-attacker.invalid'),
    );
    assert.equal(
      requests.length,
      0,
      'sanitization must prevent even attempted external requests',
    );
  });
  it('restores layout independently of later text and color edits and supports undo', async () => {
    const result = await run(
      `session.reset();session.style([id()],'width','14rem',scope);session.style([id()],'margin-left','7px',scope);const el=session.document.querySelector('#first');session.free([id()],scope);session.free([id()],scope);session.text(id(),'Kept text');session.style([id()],'color','red',scope);session.style([id()],'left','100px',scope);session.restoreLayout([id()]);const css=session.document.defaultView.getComputedStyle(el);const restored={position:css.position,width:css.width,margin:css.marginLeft,color:css.color,text:el.textContent};session.undo();const undone=session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).position;session.redo();return {restored,undone,redone:session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).position};`,
    );
    assert.equal(result.restored.width, '224px');
    assert.equal(result.restored.margin, '7px');
    assert.equal(result.restored.color, 'rgb(255, 0, 0)');
    assert.match(result.restored.text, /Kept text/);
    assert.notEqual(result.restored.position, 'absolute');
    assert.equal(result.undone, 'absolute');
    assert.equal(result.redone, result.restored.position);
  });

  it('applies quick layout atomically, respects class scope, and undoes once', async () => {
    const result = await run(
      `session.reset();const {applyStyles}=await import('/src/features/design-editor/services/quickActions.ts');const before=session.past.length;applyStyles(session,[id()],{display:'flex','flex-direction':'column',gap:'24px'},{...scope,scope:'class',className:'card'});const styles=[...session.document.querySelectorAll('.card')].map(el=>{const css=session.document.defaultView.getComputedStyle(el);return [css.display,css.flexDirection,css.gap]});const count=session.past.length-before;session.undo();const undone=session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).display;session.redo();return {styles,count,undone,redone:session.document.defaultView.getComputedStyle(session.document.querySelector('#first')).gap};`,
    );
    assert.ok(
      result.styles.every((values) => values.join() === 'flex,column,24px'),
    );
    assert.equal(result.count, 1);
    assert.notEqual(result.undone, 'flex');
    assert.equal(result.redone, '24px');
  });
  it('matches border-box sizes and pastes appearance without overwriting content or placement', async () => {
    const result = await run(
      `session.reset();const {applyStyles,matchSize,copyAppearance}=await import('/src/features/design-editor/services/quickActions.ts');const first=session.document.querySelector('#first'),second=session.document.querySelector('#second');const ids=[model.nodeId(first),model.nodeId(second)];const reference=first.getBoundingClientRect().width;matchSize(session,ids,'width',scope);const matched=second.getBoundingClientRect().width;session.undo();const restored=second.getBoundingClientRect().width;const currentFirst=session.document.querySelector('#first'),currentSecond=session.document.querySelector('#second');const text=currentSecond.textContent;const position=session.document.defaultView.getComputedStyle(currentSecond).position;session.style([ids[0]],'background-color','#ff0000',scope);const before=session.past.length;applyStyles(session,[ids[1]],copyAppearance(currentFirst),scope);return {reference,matched,restored,count:session.past.length-before,text:currentSecond.textContent===text,position:session.document.defaultView.getComputedStyle(currentSecond).position===position,color:session.document.defaultView.getComputedStyle(currentSecond).backgroundColor,html:session.html()};`,
    );
    assert.equal(result.matched, result.reference);
    assert.notEqual(result.restored, result.matched);
    assert.equal(result.count, 1);
    assert.equal(result.text, true);
    assert.equal(result.position, true);
    assert.equal(result.color, 'rgb(255, 0, 0)');
    assert.ok(result.html.includes('rgb(255, 0, 0)'));
  });

  it('explains unavailable preview on keyboard focus', async () => {
    await b.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const result = await run(
      `const wrapper=document.querySelector('.disabled-tooltip');wrapper.focus();return {disabled:wrapper.querySelector('button').disabled,tooltip:getComputedStyle(wrapper.querySelector('[role=tooltip]')).display,text:wrapper.querySelector('[role=tooltip]').textContent};`,
    );
    assert.equal(result.disabled, true);
    assert.equal(result.tooltip, 'block');
    assert.match(result.text, /HTML/);
  });
  it('opens a file through the editor UI and synchronizes canvas and layer selection', async () => {
    await run(
      `frame.remove();const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(fixture)}],'ui-fixture.html',{type:'text/html'}));const input=document.querySelector('.design-toolbar input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));`,
    );
    await until(
      `document.querySelector('.design-filename')?.textContent==='ui-fixture.html' && !!document.querySelector('iframe')?.contentDocument.querySelector('#first')`,
    );
    await run(
      `const el=document.querySelector('iframe').contentDocument.querySelector('#first');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:40,clientY:120}));el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,clientX:40,clientY:120}));`,
    );
    await until(`!!document.querySelector('.selection-box')`);
    assert.equal(
      await b.evaluate(`document.querySelector('#design-width').value`),
      '12rem',
    );
    assert.equal(
      await b.evaluate(`document.querySelectorAll('.layer-row.active').length`),
      1,
    );
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').sandbox.contains('allow-scripts')`,
      ),
      false,
    );
  });
  it('keeps original important values outside responsive edits and restores their priority on reset', async () => {
    const result = await run(
      `const {DesignSession}=await import('/src/features/design-editor/services/session.ts');const custom=new DesignSession(()=>{});const temp=document.createElement('iframe');temp.width='375';temp.srcdoc=custom.open('<style>#a {color:blue!important}</style><p id="a" style="color:green!important">Priority</p>','priority.html').html;await new Promise(r=>{temp.onload=r;document.body.append(temp)});custom.attach(temp.contentDocument);const el=custom.document.querySelector('#a');const customId=model.nodeId(el);custom.style([customId],'color','red',{...scope,width:375,responsive:true});const mobile=temp.contentWindow.getComputedStyle(el).color;temp.width='1440';await new Promise(r=>setTimeout(r,80));const desktop=temp.contentWindow.getComputedStyle(el).color;custom.style([customId],'color','',{...scope,width:375,responsive:true});const restored=el.style.getPropertyPriority('color');temp.remove();return {mobile,desktop,restored};`,
    );
    assert.deepEqual(result, {
      mobile: 'rgb(255, 0, 0)',
      desktop: 'rgb(0, 128, 0)',
      restored: 'important',
    });
  });
  it('resizes through a real pointer gesture and undoes once through keyboard shortcuts', async () => {
    const rect = await b.evaluate(
      `(()=>{const r=document.querySelector('.resize-handle.se').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`,
    );
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: rect.x,
      y: rect.y,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      buttons: 1,
      x: rect.x,
      y: rect.y,
      button: 'left',
      clickCount: 1,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: rect.x + 26,
      y: rect.y + 13,
      buttons: 1,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      buttons: 0,
      x: rect.x + 26,
      y: rect.y + 13,
      button: 'left',
      clickCount: 1,
    });
    await wait(120);
    const width = await b.evaluate(
      `document.querySelector('iframe').contentWindow.getComputedStyle(document.querySelector('iframe').contentDocument.querySelector('#first')).width`,
    );
    assert.equal(width, '232px');
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'z',
      code: 'KeyZ',
      modifiers: 2,
    });
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'z',
      code: 'KeyZ',
      modifiers: 2,
    });
    await until(
      `document.querySelector('iframe').contentWindow.getComputedStyle(document.querySelector('iframe').contentDocument.querySelector('#first')).width==='192px'`,
    );
    assert.equal(
      await b.evaluate(`document.querySelector('#design-width').value`),
      '12rem',
    );
  });
  it('accepts safe SVG data images and rejects active SVG data payloads', async () => {
    const result = await run(
      `const {safeResource}=await import('/src/features/design-editor/services/security.ts');const good='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="red"/></svg>');const bad='data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>');return {good:safeResource(good),bad:safeResource(bad)};`,
    );
    assert.deepEqual(result, { good: true, bad: false });
  });
  it('moves an explicitly free-positioned component through real pointer events', async () => {
    await run(
      `[...document.querySelectorAll('.design-inspector button')].find(button=>button.textContent.includes('자유 배치로 전환')).click();`,
    );
    await wait(80);
    const point = await b.evaluate(
      `(()=>{const f=document.querySelector('iframe');const el=f.contentDocument.querySelector('#first');const r=el.getBoundingClientRect();const v=f.getBoundingClientRect();return {x:v.left+(r.left+15)*.65,y:v.top+(r.top+15)*.65,left:el.getBoundingClientRect().left}})()`,
    );
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: point.x,
      y: point.y,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: point.x,
      y: point.y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: point.x + 26,
      y: point.y + 13,
      buttons: 1,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: point.x + 26,
      y: point.y + 13,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    const result = await b.evaluate(
      `(()=>{const f=document.querySelector('iframe');const el=f.contentDocument.querySelector('#first');return {left:el.getBoundingClientRect().left,position:f.contentWindow.getComputedStyle(el).position}})()`,
    );
    assert.equal(result.position, 'absolute');
    assert.ok(Math.abs(result.left - point.left - 40) < 1);
  });
  it('reveals canvas selection inside collapsed and scrolled layers with visible controls', async () => {
    await run(
      `window.confirm=()=>true;const transfer=new DataTransfer();transfer.items.add(new File(['<main>'+Array.from({length:100},(_,i)=>'<section><p id="item-'+i+'">'+('Long layer name '.repeat(8))+i+'</p></section>').join('')+'</main>'],'long.html',{type:'text/html'}));const input=document.querySelector('.design-toolbar input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));`,
    );
    await until(
      `!!document.querySelector('iframe')?.contentDocument.querySelector('#item-99')`,
    );
    await run(
      `document.querySelector('.layer-row button').click();const el=document.querySelector('iframe').contentDocument.querySelector('#item-99');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0}));`,
    );
    await until(`!!document.querySelector('.layer-row.active')`);
    const result = await b.evaluate(
      `(()=>{const list=document.querySelector('.layer-list');const row=document.querySelector('.layer-row.active');const button=row.querySelector('button:last-child');const l=list.getBoundingClientRect(),r=row.getBoundingClientRect(),v=button.getBoundingClientRect();return {scrolled:list.scrollTop>0,visible:r.top>=l.top&&r.bottom<=l.bottom+1,control:v.right<=l.right&&v.left>=l.left,noHorizontalOverflow:list.scrollWidth===list.clientWidth};})()`,
    );
    assert.deepEqual(result, {
      scrolled: true,
      visible: true,
      control: true,
      noHorizontalOverflow: true,
    });
  });
  it('supports direct home, screenshot and design routes without losing screenshot controls', async () => {
    const result = await run(
      `const route=document.createElement('iframe');route.width='1440';route.height='900';const visit=async(path)=>{route.src=location.origin+path;await new Promise(resolve=>{route.onload=resolve;document.body.append(route)});for(let i=0;i<100;i++){if(route.contentDocument.querySelector('#root')?.children.length)break;await new Promise(r=>setTimeout(r,30));}};await visit('/');const links=[...route.contentDocument.querySelectorAll('.home-tool')].map(link=>link.getAttribute('href'));await visit('/screenshot');const screenshot=!!route.contentDocument.querySelector('.editor .preset-select select')&&!!route.contentDocument.querySelector('.editor input[type="file"]');await visit('/design');const design=!!route.contentDocument.querySelector('.design-welcome');route.remove();return {links,screenshot,design};`,
    );
    assert.deepEqual(result, {
      links: ['/screenshot', '/design'],
      screenshot: true,
      design: true,
    });
  });
  it('uses quick design controls and preserves copied styles across deselection', async () => {
    await run(
      `window.confirm=()=>true;const transfer=new DataTransfer();transfer.items.add(new File(['<main><div id="source" style="background:#ff0000;padding:10px"><p>Source</p><p>Second</p></div><div id="target" style="background:#0000ff">Target</div></main>'],'quick.html',{type:'text/html'}));const input=document.querySelector('.design-toolbar input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));`,
    );
    await until(
      `!!document.querySelector('iframe')?.contentDocument.querySelector('#source')`,
    );
    const select = async (selector) => {
      await run(
        `const store=(await import('/src/features/design-editor/stores/useDesign.ts')).useDesign;const el=document.querySelector('iframe').contentDocument.querySelector(` +
          JSON.stringify(selector) +
          `);store.getState().select(el?[el.getAttribute('data-sb-node')]:[]);`,
      );
      await wait(50);
    };

    const click = async (text) =>
      run(
        `[...document.querySelectorAll('.quick-design button')].find(button=>button.textContent===` +
          JSON.stringify(text) +
          `).click();`,
      );
    await select('#source');
    await click('세로 ↓');
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').contentWindow.getComputedStyle(document.querySelector('iframe').contentDocument.querySelector('#source')).flexDirection`,
      ),
      'column',
    );
    await click('스타일 복사');
    await select('#missing');
    await select('#target');
    await click('스타일 붙여넣기');
    assert.deepEqual(
      await b.evaluate(
        `(()=>{const f=document.querySelector('iframe'),el=f.contentDocument.querySelector('#target');return {text:el.textContent,color:f.contentWindow.getComputedStyle(el).backgroundColor,preview:document.querySelector('.disabled-tooltip button').disabled};})()`,
      ),
      { text: 'Target', color: 'rgb(255, 0, 0)', preview: false },
    );
  });
  it('applies inspector text immediately and restores it with undo', async () => {
    await openInteractionFixture();
    await run(
      `const f=document.querySelector('iframe');const store=(await import('/src/features/design-editor/stores/useDesign.ts')).useDesign;store.getState().select([f.contentDocument.querySelector('#title').getAttribute('data-sb-node')]);`,
    );
    await until(`!!document.querySelector('.design-inspector textarea')`);
    await run(
      `const input=document.querySelector('.design-inspector textarea');input.focus();input.select();`,
    );
    await b.send('Input.insertText', { text: 'Immediate title' });
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').contentDocument.querySelector('#title').textContent`,
      ),
      'Immediate title',
    );
    await run(`document.querySelector('.design-inspector textarea').blur();`);
    await until(
      `!document.querySelector('button[aria-label="실행 취소"]').disabled`,
    );
    await run(
      `[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='실행 취소').click();`,
    );
    await until(
      `document.querySelector('.design-inspector textarea')?.value==='Original title'`,
    );
  });
  it('edits rendered text without a popup and commits one undo step', async () => {
    await openInteractionFixture();
    await run(
      `document.querySelector('iframe').contentDocument.querySelector('#title').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));`,
    );
    await until(
      `document.querySelector('iframe').contentDocument.querySelector('#title').isContentEditable`,
    );
    assert.equal(
      await b.evaluate(`!!document.querySelector('.inline-text-editor')`),
      false,
    );
    await b.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'a',
      code: 'KeyA',
      modifiers: 2,
      windowsVirtualKeyCode: 65,
      commands: ['selectAll'],
    });
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'a',
      code: 'KeyA',
      modifiers: 2,
    });
    await b.send('Input.insertText', { text: 'On canvas' });
    const transient = await run(
      `const d=document.querySelector('iframe').contentDocument;const {serialize,exportHtml}=await import('/src/features/design-editor/services/document.ts');const {captureDocument}=await import('/src/features/collaboration/services/document.ts');return {snapshot:serialize(d).includes('contenteditable'),html:exportHtml(d).includes('contenteditable'),shared:JSON.stringify(captureDocument(d)).includes('contenteditable')};`,
    );
    assert.deepEqual(transient, {
      snapshot: false,
      html: false,
      shared: false,
    });
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').contentDocument.querySelector('#title').textContent`,
      ),
      'On canvas',
    );
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
    });
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
    });
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').contentDocument.querySelector('#title').hasAttribute('contenteditable')`,
      ),
      false,
    );
    await run(
      `[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='실행 취소').click();`,
    );
    await until(
      `document.querySelector('iframe').contentDocument.querySelector('#title').textContent==='Original title'`,
    );
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').contentDocument.querySelector('#title').hasAttribute('contenteditable')`,
      ),
      false,
    );
  });
  it('cancels inline text with Escape and preserves nested markup', async () => {
    await openInteractionFixture();
    const before = await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('#nested').innerHTML`,
    );
    await run(
      `document.querySelector('iframe').contentDocument.querySelector('#nested').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));`,
    );
    await b.send('Input.insertText', { text: 'Temporary' });
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
    });
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
    });
    assert.equal(
      await b.evaluate(
        `document.querySelector('iframe').contentDocument.querySelector('#nested').innerHTML`,
      ),
      before,
    );
  });
  it('reorders flow components over nested content before release and undoes once', async () => {
    await openInteractionFixture();
    const points = await run(
      `const f=document.querySelector('iframe'),v=f.getBoundingClientRect();const point=(selector,edge)=>{const r=f.contentDocument.querySelector(selector).getBoundingClientRect();return {x:v.left+(r.left+(edge?5:r.width*.8))*.65,y:v.top+(r.top+(edge?5:r.height*.8))*.65}};return {start:point('#one',true),end:point('#two span',false)};`,
    );
    await pointerDrag(
      points.start,
      points.end,
      async () => {
        await until(
          `document.querySelector('iframe').contentDocument.querySelector('#row').firstElementChild.id==='two'`,
        );
      },
      1,
    );
    await run(
      `[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='실행 취소').click();`,
    );
    await until(
      `document.querySelector('iframe').contentDocument.querySelector('#row').firstElementChild.id==='one'`,
    );
  });
  it('moves relative components with the mouse', async () => {
    await openInteractionFixture();
    const point = await run(
      `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector('#relative').getBoundingClientRect();return {x:v.left+(r.left+5)*.65,y:v.top+(r.top+5)*.65};`,
    );
    await pointerDrag(point, { x: point.x + 26, y: point.y + 13 });
    const result = await run(
      `const f=document.querySelector('iframe'),css=f.contentWindow.getComputedStyle(f.contentDocument.querySelector('#relative'));return {left:parseFloat(css.left),top:parseFloat(css.top)};`,
    );
    assert.ok(Math.abs(result.left - 40) < 1);
    assert.ok(Math.abs(result.top - 20) < 1);
  });
});

async function openInteractionFixture() {
  const html =
    '<style>#row span{display:block}body{margin:0;padding:24px}#row{display:flex;gap:20px}#row>div{padding:20px;width:180px;height:80px;background:#eee}#relative{position:relative;width:200px;height:80px;background:#ddd;margin-top:20px}</style><h1 id="title">Original title</h1><p id="nested">Before <strong>nested</strong> after</p><main id="row"><div id="one"><span>One</span></div><div id="two"><span>Two</span></div></main><div id="relative">Relative</div>';
  await run(
    `window.confirm=()=>true;const store=(await import('/src/features/design-editor/stores/useDesign.ts')).useDesign;store.getState().update({zoom:.65});const transfer=new DataTransfer();transfer.items.add(new File([` +
      JSON.stringify(html) +
      `],'interaction.html',{type:'text/html'}));const input=document.querySelector('.design-toolbar input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));`,
  );
  await until(
    `!!document.querySelector('iframe')?.contentDocument.querySelector('#relative')`,
  );
  await wait(100);
}

async function pointerDrag(start, end, during = async () => {}, modifiers = 0) {
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...start,
    button: 'left',
    buttons: 1,
    clickCount: 1,
    modifiers,
  });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    ...end,
    buttons: 1,
    modifiers,
  });
  await during();
  await b.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...end,
    button: 'left',
    buttons: 0,
    clickCount: 1,
    modifiers,
  });
  await wait(50);
}

it('measures repeated hover on the same component only once', async () => {
  await openInteractionFixture();
  await wait(100);
  const count = await run(
    `const d=document.querySelector('iframe').contentDocument;const el=d.querySelector('#title');let count=0;const original=el.getBoundingClientRect.bind(el);el.getBoundingClientRect=()=>{count++;return original()};for(let i=0;i<100;i++)el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:50,clientY:50}));return count;`,
  );
  assert.ok(
    count <= 1,
    'Same-element hover should not measure geometry on every pointer move',
  );
});

it('opens property help with a decoded example and closes it with Escape at desktop and mobile sizes', async () => {
  await run(
    `const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');const d=document.querySelector('iframe').contentDocument;useDesign.getState().select([d.querySelector('#relative').getAttribute('data-sb-node')]);`,
  );
  await until(`!!document.querySelector('[aria-label="width 도움말"]')`);

  for (const width of [1600, 390]) {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await run(
      `const button=document.querySelector('[aria-label="width 도움말"]');button.focus();button.click();`,
    );
    await until(`!!document.querySelector('dialog[open]')`);
    const result = await run(
      `const dialog=document.querySelector('dialog[open]'),img=dialog.querySelector('img');await img.decode();const r=dialog.getBoundingClientRect();return {image:img.naturalWidth>0,visible:r.left>=0&&r.right<=innerWidth,example:dialog.textContent.includes('240px'),description:dialog.textContent.includes('너비')};`,
    );
    assert.ok(Object.values(result).every(Boolean), JSON.stringify(result));
    const screenshot = await b.send('Page.captureScreenshot', {
      format: 'png',
    });
    const { writeFile } = await import('node:fs/promises');
    await writeFile(
      new URL('../.verification/help-' + width + '.png', import.meta.url),
      Buffer.from(screenshot.data, 'base64'),
    );
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await b.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await until(`!document.querySelector('dialog')`);
  }

  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
});

it('keeps help controls sized and attached throughout the inspector at every panel width', async () => {
  await run(
    `const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');const d=document.querySelector('iframe').contentDocument,e=d.querySelector('#relative');e.style.backgroundImage='linear-gradient(90deg, #2563eb, #a78bfa)';useDesign.getState().select([e.getAttribute('data-sb-node')]);useDesign.getState().refresh();`,
  );
  await until(`!!document.querySelector('.quick-design')`);
  const { writeFile } = await import('node:fs/promises');

  for (const width of [250, 300, 480]) {
    await run(
      `const p=document.querySelector('.design-inspector');p.style.width='${width}px';p.scrollTop=0;`,
    );
    await wait(50);

    for (const section of ['top', 'background']) {
      const backgroundSection = section === 'background';

      if (backgroundSection) {
        await run(
          `const p=document.querySelector('.design-inspector'),s=[...p.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent==='배경');s.open=true;`,
        );
        await until(`!!document.querySelector('.gradient-editor')`);
        await run(
          `const p=document.querySelector('.design-inspector'),s=[...p.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent==='배경');p.scrollTop+=s.getBoundingClientRect().top-p.getBoundingClientRect().top;`,
        );
      }

      const result = await run(
        `const p=document.querySelector('.design-inspector');const visible=e=>e.getBoundingClientRect().width>0;const buttons=[...p.querySelectorAll('.design-help-button')].filter(visible);const badSizes=buttons.filter(e=>{const r=e.getBoundingClientRect();return Math.abs(r.width-20)>.1||Math.abs(r.height-20)>.1}).map(e=>e.ariaLabel);const detached=[...p.querySelectorAll('.design-help-action')].filter(visible).filter(e=>{const [a,b]=[...e.children].map(c=>c.getBoundingClientRect());return a.right>b.left||Math.abs((a.top+a.bottom-b.top-b.bottom)/2)>1}).map(e=>e.textContent);return {badSizes,detached,overflow:p.scrollWidth>p.clientWidth};`,
      );
      assert.deepEqual(
        result,
        { badSizes: [], detached: [], overflow: false },
        width + ' ' + section,
      );
      await run(
        `await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));`,
      );
      const clip = await run(
        `const r=document.querySelector('.design-inspector').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1};`,
      );
      const shot = await b.send('Page.captureScreenshot', {
        format: 'png',
        clip,
      });
      await writeFile(
        new URL(
          '../.verification/panel-' + width + '-' + section + '.png',
          import.meta.url,
        ),
        Buffer.from(shot.data, 'base64'),
      );
    }
  }
});

it('centers the HTML viewport between the side panels', async () => {
  await run(
    `const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');useDesign.getState().update({zoom:0.5});`,
  );
  await wait(100);
  const result = await run(
    `const s=document.querySelector('.design-stage'),r=s.getBoundingClientRect(),f=s.querySelector('iframe').getBoundingClientRect();return {dx:Math.abs(f.left+f.width/2-r.left-s.clientWidth/2),dy:Math.abs(f.top+f.height/2-r.top-s.clientHeight/2)};`,
  );
  assert.ok(result.dx <= 1 && result.dy <= 1, JSON.stringify(result));
  const shot = await b.send('Page.captureScreenshot', { format: 'png' });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(
    new URL('../.verification/canvas-centered.png', import.meta.url),
    Buffer.from(shot.data, 'base64'),
  );
});

it('fits the home, editor and help pages within narrow viewports', async () => {
  for (const width of [360, 768, 1280]) {
    for (const path of ['/', '/screenshot', '/design', '/guide', '/faq']) {
      const size = await run(`
        const route=document.createElement('iframe');
        route.style.cssText='width:${width}px;height:800px;border:0';
        route.src=${JSON.stringify(path)};
        await new Promise(resolve=>{route.onload=resolve;document.body.append(route)});
        const d=route.contentDocument;
        for(let i=0;i<100&&!d.querySelector('main');i++) await new Promise(resolve=>setTimeout(resolve,20));
        await d.fonts.ready;
        const result={loaded:!!d.querySelector('main'),overflow:d.documentElement.scrollWidth-d.documentElement.clientWidth};
        if(result.overflow>1) result.outside=[...d.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>d.documentElement.clientWidth+1).slice(0,8).map(e=>[e.tagName,e.className,Math.round(e.getBoundingClientRect().right)]);
        route.remove();
        return result;
      `);
      assert.ok(
        size.loaded && size.overflow <= 1,
        path + ' at ' + width + ': ' + JSON.stringify(size),
      );
    }
  }
});
