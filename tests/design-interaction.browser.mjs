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
