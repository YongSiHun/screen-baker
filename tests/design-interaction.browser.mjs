import { before, after, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { browser } from './browser-helper.mjs';

let server;
let b;
const html = `<!doctype html><div id="root"></div><script type="module">
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {DesignCanvas} from '/src/features/design-editor/components/DesignCanvas.tsx';
import {DesignSession} from '/src/features/design-editor/services/session.ts';
import {useDesign} from '/src/features/design-editor/stores/useDesign.ts';
import '/src/styles.css';
window.notifications=0;
window.session=new DesignSession(()=>{window.notifications++;useDesign.getState().refresh()});
const source=session.open('<style>body{margin:24px}h1{caret-color:transparent;user-select:none;cursor:none}#row{display:flex;gap:20px}#row>div{width:180px;height:80px;background:#ddd}</style><h1 id="title">Original title</h1><div id="row"><div id="one">One</div><div id="two">Two</div></div>','interaction.html').html;
createRoot(document.getElementById('root')).render(createElement(DesignCanvas,{session,source,collaboration:null}));
</script>`;

async function until(expression) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const ready = await b.evaluate(expression);

    if (ready) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error(
    'Timed out: ' +
      expression +
      '\n' +
      JSON.stringify(
        b.events.filter(
          (event) =>
            event.method === 'Runtime.exceptionThrown' ||
            event.method === 'Runtime.consoleAPICalled',
        ),
      ),
  );
}

const run = (body) => b.evaluate(`(async()=>{${body}})()`);

before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    resolve: { dedupe: ['react', 'react-dom'] },
    cacheDir: '.verification/interaction-vite',
    appType: 'custom',
    server: { host: '127.0.0.1', port: 5191, strictPort: true, watch: null },
    optimizeDeps: {
      noDiscovery: true,
      include: [
        'react',
        'react/jsx-dev-runtime',
        'react/jsx-runtime',
        'react-dom/client',
        'react-dom',
        'zustand',
      ],
    },
    plugins: [
      {
        name: 'interaction-fixture',
        configureServer(vite) {
          vite.middlewares.use('/interaction.html', async (_req, res) => {
            res.setHeader('Content-Type', 'text/html');
            res.end(await vite.transformIndexHtml('/interaction.html', html));
          });
        },
      },
    ],
  });
  await server.listen();
  b = await browser({ profileName: 'interaction-regressions', port: 9349 });
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', {
    url: 'http://127.0.0.1:5191/interaction.html',
  });
  await until(`!!window.session?.document?.querySelector('#title')`);
});

after(async () => {
  await b?.close();
  await server?.close();
});

async function point(selector) {
  return run(
    `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:v.left+(r.left+r.width/2)*.65,y:v.top+(r.top+r.height/2)*.65};`,
  );
}

async function drag(start, end, during = () => {}, modifiers = 0) {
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
}

it('moves static text before release without refreshing panels and undoes once', async () => {
  const start = await point('#title');
  await drag(start, { x: start.x + 39, y: start.y + 26 }, async () => {
    await until(
      `parseFloat(session.document.defaultView.getComputedStyle(session.document.querySelector('#title')).left)>50`,
    );
    const result = await run(
      `const e=session.document.querySelector('#title');return {left:parseFloat(session.document.defaultView.getComputedStyle(e).left),top:parseFloat(session.document.defaultView.getComputedStyle(e).top)};`,
    );
    assert.ok(Math.abs(result.left - 60) < 1);
    assert.ok(Math.abs(result.top - 40) < 1);
    const count = await b.evaluate('notifications');
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: start.x + 52,
      y: start.y + 39,
      buttons: 1,
    });
    await until(
      `parseFloat(session.document.defaultView.getComputedStyle(session.document.querySelector('#title')).left)>70`,
    );
    assert.equal(await b.evaluate('notifications'), count);
  });
  assert.equal(await b.evaluate('session.past.length'), 1);
  await run('session.undo();');
  assert.equal(
    await b.evaluate(
      `session.document.defaultView.getComputedStyle(session.document.querySelector('#title')).position`,
    ),
    'static',
  );
});

it('retains live reordering for flex siblings', async () => {
  const start = await point('#one');
  const end = await point('#two');
  end.x += 40;
  await drag(
    start,
    end,
    () =>
      until(
        `session.document.querySelector('#row').firstElementChild.id==='two'`,
      ),
    1,
  );
  await run('session.undo();');
  assert.equal(
    await b.evaluate(
      `session.document.querySelector('#row').firstElementChild.id`,
    ),
    'one',
  );
});

it('shows the caret and permits mouse placement while typing without panel refreshes', async () => {
  await run(
    `session.document.querySelector('#title').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));`,
  );
  await until(`session.document.querySelector('#title').isContentEditable`);
  const count = await b.evaluate('notifications');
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
  await b.send('Input.insertText', { text: 'Visible caret' });
  const result = await run(
    `const e=session.document.querySelector('#title'),s=session.document.getSelection(),css=session.document.defaultView.getComputedStyle(e);const {serialize,exportHtml}=await import('/src/features/design-editor/services/document.ts');return {focused:session.document.activeElement===e,collapsed:s.isCollapsed,offset:s.anchorOffset,caret:css.caretColor,cursor:css.cursor,select:css.userSelect,clean:!serialize(session.document).includes('contenteditable')&&!exportHtml(session.document).includes('caret-color: #2563eb')};`,
  );
  assert.deepEqual(result, {
    focused: true,
    collapsed: true,
    offset: 13,
    caret: 'rgb(37, 99, 235)',
    cursor: 'text',
    select: 'text',
    clean: true,
  });
  assert.equal(await b.evaluate('notifications'), count);
  const p = await point('#title');
  p.x = await run(
    `const f=document.querySelector('iframe'),r=f.contentDocument.querySelector('#title').getBoundingClientRect();return f.getBoundingClientRect().left+(r.left+5)*.65;`,
  );
  await b.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...p,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...p,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
  assert.ok(
    await b.evaluate(`session.document.getSelection().anchorOffset<13`),
  );
  await b.send('Input.insertText', { text: 'X' });
  await b.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
  });
  assert.equal(
    await b.evaluate('session.document.adoptedStyleSheets.length'),
    0,
  );
  await run('session.undo();');
  assert.equal(
    await b.evaluate(`session.document.querySelector('#title').textContent`),
    'Original title',
  );
});

it('rolls back an oversized interactive transaction before committing it', async () => {
  const result = await run(
    `const before=session.document.body.innerHTML;const history=session.past.length;session.begin(true);session.edit(d=>{d.body.append(...Array.from({length:10001},()=>d.createElement('span')))});let rejected=false;try{session.end()}catch{rejected=true}return {rejected,restored:session.document.body.innerHTML===before,history:session.past.length===history,closed:session.checkpoint===null};`,
  );
  assert.deepEqual(result, {
    rejected: true,
    restored: true,
    history: true,
    closed: true,
  });
});

it('supports select all, group, copy, cut, paste and their undo history', async () => {
  const result = await run(`
    const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');
    const {handleShortcut}=await import('/src/features/design-editor/hooks/useDesignShortcuts.ts');
    const {nodeId,serialize}=await import('/src/features/design-editor/services/document.ts');
    const key=(key,extra={})=>{const e=new KeyboardEvent('keydown',{key,ctrlKey:true,cancelable:true,...extra});handleShortcut(e,session);return e.defaultPrevented};
    const original=serialize(session.document);
    const all=key('a')&&useDesign.getState().selected.length===session.document.body.children.length;
    key('g');const group=useDesign.getState().selected[0];
    const grouped=session.document.body.children.length===1&&session.document.body.firstElementChild.getAttribute('data-sb-name')==='그룹';
    key('c');const copied=!!session.clipboard;
    key('x');const cut=session.document.body.children.length===0&&useDesign.getState().selected.length===0;
    key('v');const pasted=session.document.body.children.length===1&&useDesign.getState().selected[0]!==group;
    key('z');const undoPaste=session.document.body.children.length===0;
    key('z');key('z');const restored=serialize(session.document)===original;
    session.clipboard='';const empty=session.paste().length===0&&serialize(session.document)===original;
    useDesign.getState().select([nodeId(session.document.body)]);
    const bodyProtected=key('x')&&session.document.body.isConnected;
    return {all,grouped,copied,cut,pasted,undoPaste,restored,empty,bodyProtected};
  `);
  assert.ok(Object.values(result).every(Boolean), JSON.stringify(result));
});

it('preserves native text shortcuts, composition, preview and edit locks', async () => {
  const result = await run(`
    const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');
    const {handleShortcut}=await import('/src/features/design-editor/hooks/useDesignShortcuts.ts');
    const {nodeId,serialize}=await import('/src/features/design-editor/services/document.ts');
    const d=session.document, before=serialize(d);
    const input=d.createElement('input');d.body.append(input);
    let native=true;
    for(const key of ['a','g','x','c','v']){
      const e=new KeyboardEvent('keydown',{key,ctrlKey:true,cancelable:true});
      input.addEventListener('keydown',e=>handleShortcut(e,session),{once:true});input.dispatchEvent(e);
      native&&=!e.defaultPrevented;
    }
    input.remove();
    const composing=new KeyboardEvent('keydown',{key:'x',ctrlKey:true,isComposing:true,cancelable:true});handleShortcut(composing,session);
    useDesign.getState().update({preview:true});
    const preview=new KeyboardEvent('keydown',{key:'a',ctrlKey:true,cancelable:true});handleShortcut(preview,session);
    useDesign.getState().update({preview:false});
    useDesign.getState().select([nodeId(d.querySelector('#title'))]);session.canEdit=()=>false;
    for(const key of ['x','g','v'])handleShortcut(new KeyboardEvent('keydown',{key,ctrlKey:true}),session);
    session.canEdit=()=>true;
    return {native,composing:!composing.defaultPrevented,preview:!preview.defaultPrevented,unchanged:serialize(d)===before};
  `);
  assert.ok(Object.values(result).every(Boolean), JSON.stringify(result));
});

it('moves parent-child selections once and ignores repeated selections and messages', async () => {
  const result = await run(`
    const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');
    const {nodeId}=await import('/src/features/design-editor/services/document.ts');
    const {movePosition}=await import('/src/features/design-editor/services/movement.ts');
    const d=session.document,parent=d.querySelector('#row'),child=d.querySelector('#one');
    const ids=[nodeId(parent),nodeId(child)];
    session.style([ids[0]],'position','relative',useDesign.getState());
    const r=child.getBoundingClientRect();movePosition(session,ids,20,10,useDesign.getState());
    const next=child.getBoundingClientRect();
    useDesign.getState().select(ids);let changes=0;const unsubscribe=useDesign.subscribe(()=>changes++);
    useDesign.getState().select([...ids]);unsubscribe();
    let measures=0;const original=parent.getBoundingClientRect.bind(parent);parent.getBoundingClientRect=()=>{measures++;return original()};
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));measures=0;
    useDesign.getState().update({message:'Only the notification changes'});
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    parent.getBoundingClientRect=original;
    return {dx:Math.round(next.x-r.x),dy:Math.round(next.y-r.y),changes,measures};
  `);
  assert.deepEqual(result, { dx: 20, dy: 10, changes: 0, measures: 0 });
});

async function installMovementFixture(markup) {
  await run(`
    const {identify}=await import('/src/features/design-editor/services/security.ts');
    const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');
    useDesign.getState().select([]);
    session.edit(d=>{d.body.innerHTML=${JSON.stringify(markup)};identify(d)});
  `);
}

it('preserves the geometry of absolute descendants when a static parent starts moving', async () => {
  await installMovementFixture(
    '<div id="moving-parent" style="margin:100px 0 0 80px;width:180px;height:100px;background:#ddd"><div id="anchored-child" style="position:absolute;left:20px;right:20px;top:20px;height:30px;background:red"></div></div>',
  );
  const before = await run(
    `const d=session.document;return ['#moving-parent','#anchored-child'].map(s=>{const r=d.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});`,
  );
  const start = await run(
    `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector('#moving-parent').getBoundingClientRect();return {x:v.left+(r.left+8)*.65,y:v.top+(r.top+8)*.65};`,
  );
  await drag(start, { x: start.x + 26, y: start.y + 13 });
  const after = await run(
    `const d=session.document;return ['#moving-parent','#anchored-child'].map(s=>{const r=d.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});`,
  );

  for (let i = 0; i < 2; i++) {
    assert.ok(
      Math.abs(after[i].x - before[i].x - 40) < 1,
      JSON.stringify({ before, after }),
    );
    assert.ok(Math.abs(after[i].y - before[i].y - 20) < 1);
    assert.ok(Math.abs(after[i].w - before[i].w) < 1);
    assert.ok(Math.abs(after[i].h - before[i].h) < 1);
  }

  await run('session.undo()');
  const restored = await run(
    `const r=session.document.querySelector('#anchored-child').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};`,
  );
  assert.deepEqual(restored, before[1]);
});

it('moves right-anchored elements without stretching them and retains SVG paint resources', async () => {
  await installMovementFixture(
    '<div style="position:relative;width:300px;height:200px"><div id="anchored" style="position:absolute;left:20px;right:20px;top:20px;height:60px;background:#ddd"></div></div><svg width="120" height="100"><defs><radialGradient id="paint" fx="25%" fy="30%"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient></defs><rect id="painted" width="100" height="80" fill="url(#paint)"/></svg>',
  );
  const result = await run(`
    const {movePosition}=await import('/src/features/design-editor/services/movement.ts');
    const {nodeId,layers}=await import('/src/features/design-editor/services/document.ts');
    const {parseHtml}=await import('/src/features/design-editor/services/security.ts');
    const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');
    const d=session.document,e=d.querySelector('#anchored'),r=e.getBoundingClientRect();
    movePosition(session,[nodeId(e)],35,15,useDesign.getState());
    const next=e.getBoundingClientRect();
    const exported=session.html(),reopened=parseHtml(exported).html;
    return {dx:next.x-r.x,dy:next.y-r.y,width:next.width-r.width,height:next.height-r.height,resources:d.querySelectorAll('defs,radialGradient,stop').length,listed:layers(d).some(l=>['defs','radialGradient','stop','style'].includes(l.tag)),paint:reopened.includes('fx="25%"')&&reopened.includes('url(#paint)')};
  `);
  assert.deepEqual(result, {
    dx: 35,
    dy: 15,
    width: 0,
    height: 0,
    resources: 4,
    listed: false,
    paint: true,
  });
});

it('allows movement beyond a clipping container and restores it with undo', async () => {
  await installMovementFixture(
    '<div id="clip" style="position:relative;overflow:hidden;width:240px;height:140px"><div id="clipped" style="width:100px;height:60px;background:#ddd"></div></div>',
  );
  const start = await point('#clipped');
  await drag(start, { x: start.x + 500, y: start.y + 400 });
  const result = await run(
    `const d=session.document,r=d.querySelector('#clipped').getBoundingClientRect(),p=d.querySelector('#clip').getBoundingClientRect();return {visibleX:Math.min(r.right,p.right)-Math.max(r.left,p.left),visibleY:Math.min(r.bottom,p.bottom)-Math.max(r.top,p.top),exists:!!d.querySelector('#clipped')};`,
  );
  assert.ok(result.visibleX < 0 && result.visibleY < 0, JSON.stringify(result));
  assert.equal(result.exists, true);
  await run('session.undo()');
  const restored = await run(
    `const r=session.document.querySelector('#clipped').getBoundingClientRect(),p=session.document.querySelector('#clip').getBoundingClientRect();return r.left>=p.left&&r.right<=p.right&&r.top>=p.top&&r.bottom<=p.bottom;`,
  );
  assert.equal(restored, true);
});

it('moves inline text without dropping its nested markup', async () => {
  await installMovementFixture(
    '<p><span id="inline-move">Inline <strong>child</strong></span> sibling</p>',
  );
  const before = await run(
    `const r=session.document.querySelector('#inline-move').getBoundingClientRect();return {x:r.x,y:r.y};`,
  );
  const start = await run(
    `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector('#inline-move').getBoundingClientRect();return {x:v.left+(r.left+4)*.65,y:v.top+(r.top+r.height/2)*.65};`,
  );
  await drag(start, { x: start.x + 26, y: start.y + 13 });
  const result = await run(
    `const e=session.document.querySelector('#inline-move'),r=e.getBoundingClientRect();return {x:r.x,y:r.y,nested:!!e.querySelector('strong')};`,
  );
  assert.ok(
    Math.abs(result.x - before.x - 40) < 1,
    JSON.stringify({ before, result }),
  );
  assert.ok(Math.abs(result.y - before.y - 20) < 1);
  assert.equal(result.nested, true);
});

it('retains percentage translations across repeated moves', async () => {
  await installMovementFixture(
    '<div id="percent-move" style="position:absolute;width:120px;height:60px;translate:50% 25%;background:#ddd"></div>',
  );
  const result = await run(
    `const {movePosition}=await import('/src/features/design-editor/services/movement.ts');const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');const e=session.document.querySelector('#percent-move'),before=e.getBoundingClientRect(),ids=[e.getAttribute('data-sb-node')];movePosition(session,ids,20,10,useDesign.getState());movePosition(session,ids,20,10,useDesign.getState());const after=e.getBoundingClientRect();return {dx:after.x-before.x,dy:after.y-before.y};`,
  );
  assert.deepEqual(result, { dx: 40, dy: 20 });
});

async function centeredCanvas() {
  return run(
    `const s=document.querySelector('.design-stage'),f=document.querySelector('iframe'),r=s.getBoundingClientRect(),d=f.getBoundingClientRect();return {dx:Math.abs(d.left+d.width/2-r.left-s.clientWidth/2),dy:Math.abs(d.top+d.height/2-r.top-s.clientHeight/2),left:s.scrollLeft,top:s.scrollTop,right:s.scrollWidth-s.clientWidth-s.scrollLeft,bottom:s.scrollHeight-s.clientHeight-s.scrollTop};`,
  );
}

it('centers the document after zoom and keeps panning room on every side', async () => {
  await run(
    `const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');useDesign.getState().update({zoom:0.5});`,
  );
  await until(
    `Math.abs(document.querySelector('iframe').getBoundingClientRect().width-720)<1`,
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  const result = await centeredCanvas();
  assert.ok(result.dx <= 1 && result.dy <= 1, JSON.stringify(result));
  assert.ok(
    result.left > 500 &&
      result.right > 500 &&
      result.top > 500 &&
      result.bottom > 500,
    JSON.stringify(result),
  );
});

it('pans across the gray workspace with the middle mouse button and Space', async () => {
  for (const middle of [true, false]) {
    const start = await run(
      `const r=document.querySelector('.design-stage').getBoundingClientRect();return {x:r.left+40,y:r.top+40};`,
    );
    const before = await run(
      `const r=document.querySelector('iframe').getBoundingClientRect();return {x:r.x,y:r.y};`,
    );
    const button = middle ? 'middle' : 'left',
      buttons = middle ? 4 : 1;

    const useSpace = !middle;

    if (useSpace) {
      await b.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: ' ',
        code: 'Space',
        windowsVirtualKeyCode: 32,
      });
    }

    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      ...start,
      button,
      buttons,
      clickCount: 1,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: start.x + 80,
      y: start.y + 60,
      button,
      buttons,
    });
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: start.x + 80,
      y: start.y + 60,
      button,
      buttons: 0,
      clickCount: 1,
    });

    if (useSpace) {
      await b.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: ' ',
        code: 'Space',
        windowsVirtualKeyCode: 32,
      });
    }

    const after = await run(
      `const r=document.querySelector('iframe').getBoundingClientRect();return {x:r.x,y:r.y};`,
    );
    assert.ok(
      Math.abs(after.x - before.x - 80) < 1,
      JSON.stringify({ middle, before, after }),
    );
    assert.ok(Math.abs(after.y - before.y - 60) < 1);
  }
});
