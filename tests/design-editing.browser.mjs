import { before, after, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { browser } from './browser-helper.mjs';

let server;
let b;
const source = process.env.DESIGN_EDITING_FILE
  ? await readFile(process.env.DESIGN_EDITING_FILE, 'utf8')
  : '<style>body{margin:0}.screen{width:370px;padding:12px;display:flex;flex-direction:column;gap:12px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.feature{padding:12px;background:#eee}.intro h1{font-size:24px}</style><main class="screen"><div class="intro"><h1>어떤 약이 궁금하세요?</h1></div><div class="grid"><article class="feature"><div><h3>정밀 식별</h3><p>모양·색상·식별문자</p></div></article><article class="feature"><h3>통합 검색</h3></article></div></main>';
const run = (body) => b.evaluate(`(async()=>{${body}})()`);

async function until(expression) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const ready = await b.evaluate(expression);

    if (ready) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error('Timed out: ' + expression);
}

before(async () => {
  server = await createServer({
    cacheDir: '.verification/editing-vite',
    server: { host: '127.0.0.1', port: 5194, strictPort: true, watch: null },
  });
  await server.listen();
  b = await browser({ profileName: 'design-editing', port: 9356 });
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', { url: 'http://127.0.0.1:5194/design' });
  await until(`!!document.querySelector('.design-welcome')`);
});

after(async () => {
  await b?.close();
  await server?.close();
});

async function openFile(html = source, ready = '.intro h1') {
  await run(
    `window.confirm=()=>true;window.previousDocument=document.querySelector('iframe')?.contentDocument;const t=new DataTransfer();t.items.add(new File([${JSON.stringify(html)}],'home_screen.html',{type:'text/html'}));const i=document.querySelector('input[type=file]');i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}));`,
  );
  await until(
    `document.querySelector('iframe')?.contentDocument!==window.previousDocument && !!document.querySelector('iframe')?.contentDocument.querySelector(${JSON.stringify(ready)})`,
  );
  await until(
    `Number(document.querySelector('.design-layers .panel-title span')?.textContent)>=2`,
  );
}

async function point(selector) {
  return run(
    `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:v.left+(r.left+8)*.65,y:v.top+(r.top+r.height/2)*.65};`,
  );
}

async function click(p, clickCount = 1) {
  await b.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...p,
    button: 'left',
    buttons: 1,
    clickCount,
  });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...p,
    button: 'left',
    buttons: 0,
    clickCount,
  });
}

async function drag(p, during = async () => {}) {
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...p,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: p.x + 26,
    y: p.y + 13,
    buttons: 1,
  });

  try {
    await during();
  } finally {
    await b.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: p.x + 26,
      y: p.y + 13,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
  }
}

it('moves a grid card without a modifier and undoes the move', async () => {
  await openFile();
  // Start on the card padding, rather than its nested text.
  const p = await run(
    `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector('.feature').getBoundingClientRect();return {x:v.left+(r.left+8)*.65,y:v.top+(r.top+8)*.65};`,
  );
  await drag(p);
  assert.deepEqual(
    await run(
      `const f=document.querySelector('iframe'),s=f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.feature'));return [Math.round(parseFloat(s.left)),Math.round(parseFloat(s.top))];`,
    ),
    [40, 20],
  );
  await run(
    `document.querySelector('button[aria-label="실행 취소"]').click();`,
  );
  assert.equal(
    await run(
      `const f=document.querySelector('iframe');return f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.feature')).position;`,
    ),
    'static',
  );
});

async function historyKey(redo = false) {
  const modifiers = redo ? 10 : 2;
  await b.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'z',
    code: 'KeyZ',
    modifiers,
  });
  await b.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'z',
    code: 'KeyZ',
    modifiers,
  });
}

it('undoes and redoes a move even after clicking into unchanged text', async () => {
  await openFile();
  await drag(await point('.intro h1'));
  await click(await point('.intro h1'));
  await until(
    `document.querySelector('iframe').contentDocument.querySelector('.intro h1').isContentEditable`,
  );
  await historyKey();
  assert.equal(
    await run(
      `const f=document.querySelector('iframe');return f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.intro h1')).position;`,
    ),
    'static',
  );
  await historyKey(true);
  assert.equal(
    await run(
      `const f=document.querySelector('iframe');return Math.round(parseFloat(f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.intro h1')).left));`,
    ),
    40,
  );
});

it('undoes uncommitted canvas text and can redo it with the keyboard', async () => {
  await openFile();
  const original = await b.evaluate(
    `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent`,
  );
  await click(await point('.intro h1'));
  await b.send('Input.insertText', { text: 'UNDO' });
  await historyKey();
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent`,
    ),
    original,
  );
  await historyKey(true);
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent.length`,
    ),
    original.length + 4,
  );
});

const nested =
  '<style>body{margin:0}main{padding:24px}#deep{width:160px;height:40px;background:#ddd}svg{display:block;width:100px;height:100px}input{display:block;width:150px}</style><main><section><div><div><div><div id="deep">Deep child</div><svg viewBox="0 0 50 50"><g transform="translate(5 5)"><rect id="shape" x="5" y="5" width="20" height="20" fill="red"/></g></svg><input id="field" value="Nested input"></div></div></div></section></main>';

it('keeps a deeply nested scaled component visible and follows the pointer', async () => {
  await openFile(
    '<style>body{margin:0}main{padding:60px;overflow:hidden;width:120px;height:400px}section{transform:scale(.8);transform-origin:0 0}#leaf{width:320px;height:200px;background:red;transform:scale(.2);transform-origin:0 0}</style><main><section><div><article><div id="leaf"></div></article></div></section></main>',
    '#leaf',
  );
  await run(
    `const e=document.querySelector('iframe').contentDocument.querySelector('#leaf'),r=e.getBoundingClientRect();window.leafBefore={x:r.x,y:r.y};`,
  );
  const p = await run(
    `const f=document.querySelector('iframe'),r=f.contentDocument.querySelector('#leaf').getBoundingClientRect(),v=f.getBoundingClientRect();return {x:v.x+(r.x+r.width/2)*.65,y:v.y+(r.y+r.height/2)*.65};`,
  );
  await drag(p);
  assert.deepEqual(
    await run(
      `const d=document.querySelector('iframe').contentDocument,e=d.querySelector('#leaf'),r=e.getBoundingClientRect();return {dx:Math.round(r.x-leafBefore.x),dy:Math.round(r.y-leafBefore.y),visible:d.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e};`,
    ),
    { dx: 40, dy: 20, visible: true },
  );
  await historyKey();
  assert.deepEqual(
    await run(
      `const r=document.querySelector('iframe').contentDocument.querySelector('#leaf').getBoundingClientRect();return [Math.round(r.x-leafBefore.x),Math.round(r.y-leafBefore.y)];`,
    ),
    [0, 0],
  );
});

for (const selector of ['#deep', '#shape', '#field']) {
  it(
    'moves nested child ' +
      selector +
      ' under the cursor without moving its parent',
    async () => {
      await openFile(nested, '#deep');
      await run(
        `const e=document.querySelector('iframe').contentDocument.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();window.nestedBefore={x:r.x,y:r.y,px:p.x,py:p.y};`,
      );
      await drag(await point(selector), async () => {
        await until(
          `(()=>{const e=document.querySelector('iframe').contentDocument.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return Math.abs(r.x-window.nestedBefore.x-40)<1})()`,
        );
        assert.deepEqual(
          await run(
            `const e=document.querySelector('iframe').contentDocument.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return [Math.round(r.x-window.nestedBefore.x),Math.round(r.y-window.nestedBefore.y)];`,
          ),
          [40, 20],
        );
      });
    },
  );
}

it('keeps the context menu visible at the bottom right and deletes the target', async () => {
  await openFile(
    '<style>body{margin:0}#bottom{position:absolute;right:0;bottom:0;width:80px;height:40px;background:red}</style><div id="bottom">Bottom</div>',
    '#bottom',
  );
  const p = await point('#bottom');
  await b.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...p,
    button: 'right',
    buttons: 2,
    clickCount: 1,
  });
  await b.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...p,
    button: 'right',
    buttons: 0,
    clickCount: 1,
  });
  await until(`!!document.querySelector('.design-context')`);
  const target = await run(
    `const menu=document.querySelector('.design-context'),r=menu.getBoundingClientRect(),button=[...menu.querySelectorAll('button')].find(e=>e.textContent.includes('삭제')),b=button.getBoundingClientRect();return {visible:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===button,x:b.x+b.width/2,y:b.y+b.height/2};`,
  );
  assert.equal(target.visible, true);
  assert.equal(target.hit, true);
  await click({ x: target.x, y: target.y });
  await until(
    `!document.querySelector('iframe').contentDocument.querySelector('#bottom')`,
  );
});

it('drags the pressed child even when its parent was selected', async () => {
  await openFile();
  await run(
    `const d=document.querySelector('iframe').contentDocument,store=(await import('/src/features/design-editor/stores/useDesign.ts')).useDesign;store.getState().select([d.querySelector('.feature').getAttribute('data-sb-node')]);`,
  );
  const p = await point('.feature h3');
  await drag(p);
  assert.deepEqual(
    await run(
      `const f=document.querySelector('iframe'),d=f.contentDocument,s=f.contentWindow.getComputedStyle(d.querySelector('.feature h3'));return {child:[Math.round(parseFloat(s.left)),Math.round(parseFloat(s.top))],parent:f.contentWindow.getComputedStyle(d.querySelector('.feature')).position,sibling:f.contentWindow.getComputedStyle(d.querySelector('.feature p')).position};`,
    ),
    { child: [40, 20], parent: 'static', sibling: 'static' },
  );
  assert.equal(
    await run(
      `const f=document.querySelector('iframe'),store=(await import('/src/features/design-editor/stores/useDesign.ts')).useDesign;return store.getState().selected[0]===f.contentDocument.querySelector('.feature h3').getAttribute('data-sb-node');`,
    ),
    true,
  );
  await run(
    `document.querySelector('button[aria-label="실행 취소"]').click();`,
  );
  assert.equal(
    await run(
      `const f=document.querySelector('iframe');return f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.feature h3')).position;`,
    ),
    'static',
  );
});

it('edits text at the first click without replacing the entire heading', async () => {
  await openFile();
  const original = await b.evaluate(
    `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent`,
  );
  const p = await point('.intro h1');
  await click(p);
  await until(
    `document.querySelector('iframe').contentDocument.querySelector('.intro h1').isContentEditable`,
  );
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.getSelection().isCollapsed`,
    ),
    true,
  );
  await b.send('Input.insertText', { text: '수정' });
  await b.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent.length`,
    ),
    original.length + 2,
  );
  await run(
    `document.querySelector('button[aria-label="실행 취소"]').click();`,
  );
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent`,
    ),
    original,
  );
});

it('moves a child under the cursor after clicking it to edit text', async () => {
  await openFile();
  await click(await point('.feature h3'));
  await until(
    `document.querySelector('iframe').contentDocument.querySelector('.feature h3').isContentEditable`,
  );
  await b.send('Input.insertText', { text: 'X' });
  const before = await run(
    `const d=document.querySelector('iframe').contentDocument;window.dragBefore=Object.fromEntries(['.feature','.feature h3','.feature p'].map(s=>{const r=d.querySelector(s).getBoundingClientRect();return [s,{x:r.x,y:r.y}]}));return d.querySelector('.feature h3').textContent;`,
  );
  await drag(await point('.feature h3'), async () => {
    await until(
      `parseFloat(document.querySelector('iframe').contentWindow.getComputedStyle(document.querySelector('iframe').contentDocument.querySelector('.feature h3')).left)>35`,
    );
    assert.deepEqual(
      await run(
        `const d=document.querySelector('iframe').contentDocument;return ['.feature','.feature h3','.feature p'].map(s=>{const r=d.querySelector(s).getBoundingClientRect(),b=window.dragBefore[s];return [Math.round(r.x-b.x),Math.round(r.y-b.y)]});`,
      ),
      [
        [0, 0],
        [40, 20],
        [0, 0],
      ],
    );
  });
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.feature h3').isContentEditable`,
    ),
    false,
  );
  await run(
    `document.querySelector('button[aria-label="실행 취소"]').click();`,
  );
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.feature h3').textContent`,
    ),
    before,
  );
});

it('moves a parent and all of its children together under the cursor', async () => {
  await openFile();
  await click(await point('.feature h3'));
  await run(
    `const d=document.querySelector('iframe').contentDocument;window.dragBefore=Object.fromEntries(['.feature','.feature h3','.feature p','.feature + .feature'].map(s=>{const r=d.querySelector(s).getBoundingClientRect();return [s,{x:r.x,y:r.y}]}));`,
  );
  const p = await run(
    `const f=document.querySelector('iframe'),v=f.getBoundingClientRect(),r=f.contentDocument.querySelector('.feature').getBoundingClientRect();return {x:v.left+(r.left+8)*.65,y:v.top+(r.top+8)*.65};`,
  );
  await drag(p, async () => {
    await until(
      `parseFloat(document.querySelector('iframe').contentWindow.getComputedStyle(document.querySelector('iframe').contentDocument.querySelector('.feature')).left)>35`,
    );
    assert.deepEqual(
      await run(
        `const d=document.querySelector('iframe').contentDocument;return ['.feature','.feature h3','.feature p','.feature + .feature'].map(s=>{const r=d.querySelector(s).getBoundingClientRect(),b=window.dragBefore[s];return [Math.round(r.x-b.x),Math.round(r.y-b.y)]});`,
      ),
      [
        [40, 20],
        [40, 20],
        [40, 20],
        [0, 0],
      ],
    );
  });
});

it('retains the editing connection and uploaded DOM after Fast Refresh', async () => {
  await openFile();
  await run(
    `window.uploadedDocument=document.querySelector('iframe').contentDocument;const path='/src/features/design-editor/components/DesignPage.tsx';const previous=await import(path),next=await import(path+'?t='+Date.now()),refresh=await import('/@react-refresh');const error=refresh.validateRefreshBoundaryAndEnqueueUpdate(path,previous,next);if(error)throw Error(error);await new Promise(r=>setTimeout(r,150));`,
  );
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument===window.uploadedDocument`,
    ),
    true,
  );
  assert.ok(
    await b.evaluate(
      `Number(document.querySelector('.design-layers .panel-title span').textContent)>2`,
    ),
  );
  const p = await point('.intro h1');
  await drag(p);
  assert.deepEqual(
    await run(
      `const f=document.querySelector('iframe'),s=f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.intro h1'));return [Math.round(parseFloat(s.left)),Math.round(parseFloat(s.top))];`,
    ),
    [40, 20],
  );
  const original = await b.evaluate(
    `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent`,
  );
  const moved = await point('.intro h1');
  await click(moved);
  await until(
    `document.querySelector('iframe').contentDocument.querySelector('.intro h1').isContentEditable`,
  );
  await b.send('Input.insertText', { text: '수정' });
  await b.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent.length`,
    ),
    original.length + 2,
  );
  await run(
    `document.querySelector('button[aria-label="실행 취소"]').click();`,
  );
  assert.equal(
    await b.evaluate(
      `document.querySelector('iframe').contentDocument.querySelector('.intro h1').textContent`,
    ),
    original,
  );
});

it('keeps a moved heading in place when its section is dragged afterwards', async () => {
  await openFile(source, '.intro h1');
  const result = await run(`
    const {prepareMovement,movePosition}=await import('/src/features/design-editor/services/movement.ts');
    const d=document.querySelector('iframe').contentDocument;
    const session={document:d,edit:fn=>fn(d)};
    const scope={scope:'element',responsive:false,width:370};
    const heading=d.querySelector('.intro h1'),section=heading.parentElement;
    function move(element,x,y) {
      const ids=[element.getAttribute('data-sb-node')];
      prepareMovement(session,ids,scope);
      movePosition(session,ids,x,y,scope);
    }
    move(heading,15,8);
    const before=heading.getBoundingClientRect(), parent=section.getBoundingClientRect();
    move(section,30,20);
    const after=heading.getBoundingClientRect(), moved=section.getBoundingClientRect();
    return [after.x-before.x,after.y-before.y,moved.x-parent.x,moved.y-parent.y].map(Math.round);
  `);
  assert.deepEqual(result, [0, 0, 30, 20]);
});
