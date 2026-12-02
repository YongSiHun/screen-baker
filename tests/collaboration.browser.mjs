import { writeFile } from 'node:fs/promises';
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { browser } from './browser-helper.mjs';
const origin = 'http://127.0.0.1:5189';
let b, second, server;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (target, code) => target.evaluate(`(async()=>{${code}})()`);
async function until(target, code) {
  for (let i = 0; i < 100; i++) {
    const isAwaitTargetEvaluateCode1 = await target.evaluate(code);

    if (isAwaitTargetEvaluateCode1) {
      return;
    }

    await pause(70);
  }

  throw new Error(
    'Timed out: ' +
      code +
      ' ' +
      JSON.stringify(
        await target.evaluate(
          "typeof state==='function'?{status:state().status,error:state().error,pending:state().pending,html:session.document?.body.innerHTML}:{}",
        ),
      ),
  );
}

async function enterPassword(tab, password) {
  await until(
    tab,
    "!!document.querySelector('dialog[open] input[type=password]')",
  );
  await run(tab, "document.querySelector('dialog[open] input').select();");
  await tab.send('Input.insertText', { text: password });
  await run(
    tab,
    "document.querySelector('dialog[open] form').requestSubmit();",
  );
}

async function anotherTab() {
  const { targetId } = await b.send('Target.createTarget', {
    url: origin + '/design',
  });
  const targets = await (await fetch('http://127.0.0.1:9348/json')).json();
  const target = targets.find((item) => item.id === targetId);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) =>
    socket.addEventListener('open', resolve, { once: true }),
  );
  const pending = new Map();
  const events = [];
  let sequence = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);

    const isMessageMethod2 = message.method;

    if (isMessageMethod2) {
      events.push(message);
    }

    const waiter = pending.get(message.id);

    const isWaiter3 = !waiter;

    if (isWaiter3) {
      return;
    }

    pending.delete(message.id);

    const isMessageError4 = message.error;

    if (isMessageError4) {
      waiter.reject(new Error(message.error.message));
    } else {
      waiter.resolve(message.result);
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send('Page.enable');
  await send('Runtime.enable');

  return {
    send,
    events,
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });

      const isResultExceptionDetails5 = result.exceptionDetails;

      if (isResultExceptionDetails5) {
        throw new Error(
          result.exceptionDetails.exception?.description ||
            result.exceptionDetails.text,
        );
      }

      return result.result.value;
    },
    close() {
      socket.close();
    },
  };
}

async function harness(target, link) {
  await until(target, `!!document.querySelector('.design-welcome')`);
  await run(
    target,
    `
  const {DesignSession}=await import('/src/features/design-editor/services/session.ts');
  const {CollaborationSession}=await import('/src/features/collaboration/services/session.ts');
  const {useCollaboration}=await import('/src/features/collaboration/stores/useCollaboration.ts');
  const model=await import('/src/features/design-editor/services/document.ts');
  const {captureDocument}=await import('/src/features/collaboration/services/document.ts');
  window.captureDocument=captureDocument;window.state=()=>useCollaboration.getState();window.model=model;
  window.session=new DesignSession(()=>{});window.frame=document.createElement('iframe');frame.sandbox='allow-same-origin';frame.width='1440';frame.height='900';document.body.append(frame);
  const load=source=>new Promise(resolve=>{frame.onload=()=>{session.attach(frame.contentDocument);resolve()};frame.srcdoc=source;});
  window.collab=new CollaborationSession(session,source=>void load(source),{onState:patch=>useCollaboration.setState(patch),selected:()=>[],refresh:()=>{}});
  window.scope={scope:'element',className:'',responsive:false,width:1440};
  ${link ? `await collab.join(${JSON.stringify(link)});` : `await load(session.open('<html><head><style>:root{--brand:red}.card{padding:10px}.first{color:red}.second{color:blue}.first{color:green}</style></head><body><div id="a" class="card first second">hello <b>nested</b></div><p id="b">second</p></body></html>','collab.html').html);await collab.create();`}
  window.id=selector=>model.nodeId(session.document.querySelector(selector));
 `,
  );
  await until(target, `state().status==='connected' && !!session.document`);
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
      env: {
        ...process.env,
        VITE_COLLABORATION_MOCK: 'true',
        VITE_DISABLE_WATCH: 'true',
      },
      stdio: 'inherit',
      windowsHide: true,
    },
  );

  for (let i = 0; i < 100; i++) {
    try {
      const isAwaitFetchOriginOk6 = (await fetch(origin)).ok;

      if (isAwaitFetchOriginOk6) {
        break;
      }
    } catch {
      /* 개발 서버의 기동을 기다린다. */
    }

    await pause(100);
  }

  b = await browser({ profileName: 'collaboration-browser', port: 9348 });
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', { url: origin + '/design' });

  try {
    await harness(b);
  } catch (error) {
    console.error(
      'EVENTS',
      JSON.stringify(
        b.events
          .filter((e) =>
            [
              'Page.frameNavigated',
              'Runtime.exceptionThrown',
              'Runtime.consoleAPICalled',
            ].includes(e.method),
          )
          .slice(-12),
      ),
    );
    throw error;
  }

  const link = await b.evaluate('state().room');
  second = await anotherTab();
  await harness(second, link);
});
after(async () => {
  second?.close();
  await b?.close();
  server?.kill();
});
test('two browser tabs load stable IDs and exchange participants', async () => {
  await until(b, 'state().participants.length===2');
  await until(second, 'state().participants.length===2');
  assert.equal(await b.evaluate("id('#a')"), await second.evaluate("id('#a')"));
  assert.equal(
    await second.evaluate(
      "session.document.defaultView.getComputedStyle(session.document.querySelector('#a')).color",
    ),
    'rgb(0, 128, 0)',
  );
  assert.match(await b.evaluate('location.href'), /\?room=.*#token=/);
});
test('concurrent independent declarations and text edits converge without echo', async () => {
  await Promise.all([
    run(
      b,
      `session.style([id('#a')],'color','#ff0000',scope);session.text(id('#a'),'changed ');`,
    ),
    run(
      second,
      `session.style([id('#a')],'background-color','#0000ff',scope);session.style([id('#b')],'width','120px',scope);`,
    ),
  ]);
  await until(b, '!state().pending');
  await until(second, '!state().pending');
  await pause(150);
  const values = (target) =>
    run(
      target,
      `const d=session.document;return {color:d.defaultView.getComputedStyle(d.querySelector('#a')).color,background:d.defaultView.getComputedStyle(d.querySelector('#a')).backgroundColor,width:d.defaultView.getComputedStyle(d.querySelector('#b')).width,text:model.directText(d.querySelector('#a')),nested:!!d.querySelector('#a b'),version:state().version};`,
    );
  const first = await values(b),
    other = await values(second);
  assert.deepEqual(first, other);
  assert.equal(first.color, 'rgb(255, 0, 0)');
  assert.equal(first.background, 'rgb(0, 0, 255)');
  assert.equal(first.text, 'changed ');
  assert.equal(first.nested, true);
  const version = first.version;
  await pause(250);
  assert.equal(await b.evaluate('state().version'), version);
});
test('same property respects server order; structural edits, gradients and variables synchronize', async () => {
  await run(b, `session.style([id('#a')],'color','#00ff00',scope);`);
  await until(b, '!state().pending');
  await pause(80);
  await run(
    second,
    `session.style([id('#a')],'color','#000000',scope);session.variable('--brand','#abcdef');session.style([id('#a')],'background-image','linear-gradient(90deg, red, blue)',scope);window.added=session.add('button');session.reparent([added],id('#a'));session.reorder([added],-1);`,
  );
  await until(second, '!state().pending');
  await until(b, `!!session.document.querySelector('#a button')`);
  const result = await run(
    b,
    `const d=session.document;return {color:d.defaultView.getComputedStyle(d.querySelector('#a')).color,gradient:d.defaultView.getComputedStyle(d.querySelector('#a')).backgroundImage,variable:d.defaultView.getComputedStyle(d.documentElement).getPropertyValue('--brand').trim()};`,
  );
  assert.equal(result.color, 'rgb(0, 0, 0)');
  assert.match(result.gradient, /linear-gradient/);
  assert.equal(result.variable, '#abcdef');
  await run(second, 'session.remove([added]);');
  await until(b, `!session.document.querySelector('#a button')`);
});
test('reset retains one shared style sheet and subsequent property edits converge', async () => {
  await run(b, 'session.reset();');
  await until(b, '!state().pending');
  await pause(80);
  await run(second, `session.style([id('#a')],'color','#112233',scope);`);
  await until(second, '!state().pending');
  await until(
    b,
    `session.document.defaultView.getComputedStyle(session.document.querySelector('#a')).color==='rgb(17, 34, 51)'`,
  );
  assert.equal(
    await b.evaluate(
      "session.document.querySelectorAll('style[data-sb-edits]').length",
    ),
    1,
  );
  assert.equal(
    await second.evaluate(
      "session.document.querySelector('style[data-sb-edits]').getAttribute('data-sb-node')",
    ),
    'sb-collaboration-edits',
  );
});
test('presence uses document coordinates and selection IDs', async () => {
  await run(b, `collab.presence({x:140,y:920},[id('#a')]);`);
  await until(
    second,
    `state().participants.some(person=>person.cursor?.y===920 && person.selected.length===1)`,
  );
  const remote = await run(
    second,
    `return state().participants.find(person=>person.cursor?.y===920)`,
  );
  assert.equal(remote.cursor.x, 140);
  assert.equal(remote.selected[0], await b.evaluate("id('#a')"));
});
test('disconnect locks editing, reconnect loads authoritative snapshot and leaving restores standalone mode', async () => {
  await run(second, 'collab.disconnected();');
  assert.equal(await second.evaluate('session.canEdit()'), false);
  const previous = await second.evaluate(
    "session.document.querySelector('#b').textContent",
  );
  await run(second, `session.text(id('#b'),'must not persist');`);
  assert.equal(
    await second.evaluate("session.document.querySelector('#b').textContent"),
    previous,
  );
  await run(b, `session.text(id('#b'),'server latest');`);
  await until(b, '!state().pending');

  try {
    await until(
      second,
      `state().status==='connected' && session.document.querySelector('#b').textContent==='server latest'`,
    );
  } catch (error) {
    console.error(
      'SECOND_EVENTS',
      JSON.stringify(
        second.events
          .filter((e) =>
            [
              'Page.frameNavigated',
              'Runtime.exceptionThrown',
              'Runtime.consoleAPICalled',
            ].includes(e.method),
          )
          .slice(-12),
      ),
    );
    throw error;
  }

  await run(second, 'collab.leave();');
  assert.equal(
    await second.evaluate('session.canEdit() && !session.collaboration'),
    true,
  );
  await until(b, 'state().participants.length===1');
});
test('remote payloads retain sandbox policy and strip active HTML', async () => {
  const result = await run(
    b,
    `const {parseHtml}=await import('/src/features/design-editor/services/security.ts');const source=parseHtml('<html><head><style data-sb-node="sheet" data-sb-edits>@layer baker-test{[data-sb-node="node"]{color:red}}</style></head><body><p data-sb-node="node" onclick="parent.attack=true">safe</p><script>parent.attack=true</script></body></html>',true).html;return {scripts:source.includes('<script'),handler:source.includes('onclick'),stable:source.includes('data-sb-node="node"'),policy:source.includes("script-src 'none'"),sandbox:frame.getAttribute('sandbox')};`,
  );
  assert.deepEqual(result, {
    scripts: false,
    handler: false,
    stable: true,
    policy: true,
    sandbox: 'allow-same-origin',
  });
});

test('editor UI creates/copies full invitations and renders remote cursors across zoom and scroll', async () => {
  await b.send('Page.navigate', { url: origin + '/design' });
  await pause(400);
  await until(b, "!!document.querySelector('.design-welcome')");
  await run(
    b,
    `window.confirm=()=>true;const transfer=new DataTransfer();transfer.items.add(new File(['<html><body style="min-height:2400px"><div id="ui-node" style="position:absolute;top:900px;width:200px;height:100px;background:blue">Shared UI</div></body></html>'],'ui.html',{type:'text/html'}));const input=document.querySelector('input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));`,
  );
  await until(
    b,
    "!!document.querySelector('iframe')?.contentDocument.querySelector('#ui-node')",
  );
  await run(
    b,
    "document.querySelector('.collaboration-controls > button').click();",
  );
  await until(b, "!!document.querySelector('.collaboration-panel .button')");
  assert.match(
    await b.evaluate(
      "document.querySelector('.collaboration-controls > button').textContent",
    ),
    /함께 편집/,
  );
  await run(
    b,
    "document.querySelector('.collaboration-panel b').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));",
  );
  assert.equal(
    await b.evaluate("!!document.querySelector('.collaboration-panel')"),
    true,
  );
  await run(
    b,
    "document.querySelector('.design-filename').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));",
  );
  await until(b, "!document.querySelector('.collaboration-panel')");
  await run(
    b,
    "document.querySelector('.collaboration-controls > button').click();",
  );
  await until(b, "!!document.querySelector('.collaboration-panel')");
  await run(
    b,
    "document.querySelector('iframe').contentDocument.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));",
  );
  await until(b, "!document.querySelector('.collaboration-panel')");
  await run(
    b,
    "document.querySelector('.collaboration-controls > button').click();",
  );
  await run(
    b,
    "document.querySelector('.collaboration-panel input[type=password]').focus();",
  );
  await b.send('Input.insertText', { text: 'sample password' });
  await run(
    b,
    "document.querySelector('.collaboration-panel .button').click();",
  );
  await until(
    b,
    "document.querySelector('.collaboration-connection')?.textContent.includes('연결 완료')",
  );
  const link = await b.evaluate('location.href');
  assert.match(link, /\?room=.*#locked=/);
  await until(b, "!document.querySelector('.collaboration-panel')");
  assert.equal(
    await b.evaluate(
      "document.querySelector('.collaboration-controls > button').getAttribute('aria-expanded')",
    ),
    'false',
  );
  await run(
    b,
    "document.querySelector('.collaboration-controls > button').click();",
  );
  await until(b, '!!document.querySelector(\'[aria-label="세션 공유 URL"]\')');
  assert.equal(
    await b.evaluate(
      'document.querySelector(\'[aria-label="세션 공유 URL"]\').value',
    ),
    link,
  );
  assert.match(
    await b.evaluate(
      "document.querySelector('.collaboration-panel').textContent",
    ),
    /세션이 초기화되고 서버 데이터가 즉시 삭제/,
  );
  await run(
    b,
    `Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedInvitation=value}}});[...document.querySelectorAll('.collaboration-panel button')].find(button=>button.textContent==='공유 링크 복사').click();`,
  );
  await until(b, 'window.copiedInvitation===location.href');
  await run(
    b,
    'document.querySelector(\'[aria-label="공유창 닫기"]\').click();',
  );
  await until(b, "!document.querySelector('.collaboration-panel')");
  await second.send('Page.navigate', { url: link });
  await enterPassword(second, 'incorrect');
  await until(second, "!!document.querySelector('dialog [role=alert]')");
  await enterPassword(second, 'sample password');
  await until(
    second,
    "document.querySelector('.collaboration-connection')?.textContent.includes('연결 완료')",
  );
  await run(
    b,
    `const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');const f=document.querySelector('iframe');useDesign.getState().update({zoom:.25});f.contentWindow.scrollTo(0,300);const el=f.contentDocument.querySelector('#ui-node');useDesign.getState().select([el.getAttribute('data-sb-node')]);await new Promise(r=>setTimeout(r,80));el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:140,clientY:600}));`,
  );
  await run(
    second,
    `const {useDesign}=await import('/src/features/design-editor/stores/useDesign.ts');useDesign.getState().update({zoom:.5});document.querySelector('iframe').contentWindow.scrollTo(0,400);`,
  );
  await until(
    second,
    "!!document.querySelector('.collaboration-cursor') && !!document.querySelector('.collaboration-selection')",
  );
  const geometry = await run(
    second,
    `const f=document.querySelector('iframe');return {cursor:Number.parseFloat(document.querySelector('.collaboration-cursor').style.top),selection:Number.parseFloat(document.querySelector('.collaboration-selection').style.top),expected:f.contentDocument.querySelector('#ui-node').getBoundingClientRect().top,scroll:f.contentWindow.scrollY};`,
  );
  assert.equal(geometry.scroll, 400);
  assert.equal(geometry.cursor, 500);
  assert.equal(geometry.selection, geometry.expected);
  const screenshot = await b.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(
    new URL('../.verification/collaboration-ui.png', import.meta.url),
    Buffer.from(screenshot.data, 'base64'),
  );
});

test('creator can stop collaboration and immediately remove the room while keeping both local canvases', async () => {
  await run(
    b,
    "document.querySelector('.collaboration-controls > button').click();",
  );
  await until(
    b,
    "!![...document.querySelectorAll('.collaboration-panel button')].find(e=>e.textContent==='협업모드 중지')",
  );
  assert.equal(
    await second.evaluate(
      "!![...document.querySelectorAll('button')].find(e=>e.textContent==='협업모드 중지')",
    ),
    false,
  );
  const roomId = await b.evaluate(
    "new URL(location.href).searchParams.get('room')",
  );
  const oldLink = await b.evaluate('location.href');
  await run(
    second,
    "document.querySelector('.collaboration-controls > button').click();",
  );
  await until(second, "!!document.querySelector('.collaboration-panel')");
  assert.equal(
    await second.evaluate("!!document.querySelector('.collaboration-end')"),
    false,
  );
  await run(
    second,
    "window.confirm=message=>{window.leavePrompt=message;return false};[...document.querySelectorAll('.collaboration-panel button')].find(e=>e.textContent==='나만 나가기').click();",
  );
  assert.match(
    await second.evaluate('window.leavePrompt'),
    /협업에서 나갈까요/,
  );
  assert.match(await second.evaluate('location.href'), /\?room=/);
  await run(
    second,
    "window.confirm=()=>true;[...document.querySelectorAll('.collaboration-panel button')].find(e=>e.textContent==='나만 나가기').click();",
  );
  await until(second, "!new URL(location.href).searchParams.has('room')");
  assert.match(await b.evaluate('location.href'), /\?room=/);
  await second.send('Page.navigate', { url: oldLink });
  await enterPassword(second, 'sample password');
  await until(
    second,
    "document.querySelector('.collaboration-connection')?.textContent.includes('연결 완료')",
  );
  await until(
    b,
    "document.querySelector('.collaboration-people').children.length===2",
  );
  const layout = await run(
    b,
    "const row=document.querySelector('.collaboration-participants'),people=row.querySelector('.collaboration-people'),buttons=[...document.querySelectorAll('.collaboration-actions button')].map(e=>e.getBoundingClientRect());return {right:Math.abs(row.getBoundingClientRect().right-people.getBoundingClientRect().right),width:Math.abs(buttons[0].width-buttons[1].width),gap:Math.round(buttons[1].left-buttons[0].right),height:buttons.every(r=>r.height>=36)};",
  );
  assert.ok(layout.right < 1);
  assert.ok(layout.width < 1);
  assert.equal(layout.gap, 8);
  assert.equal(layout.height, true);
  const panelScreenshot = await b.send('Page.captureScreenshot', {
    format: 'png',
  });
  await writeFile(
    new URL('../.verification/collaboration-panel.png', import.meta.url),
    Buffer.from(panelScreenshot.data, 'base64'),
  );
  await run(
    b,
    "window.confirm=()=>false;[...document.querySelectorAll('.collaboration-panel button')].find(e=>e.textContent==='협업모드 중지').click();",
  );
  assert.match(await b.evaluate('location.href'), /\?room=/);
  await run(
    b,
    "window.confirm=()=>true;[...document.querySelectorAll('.collaboration-panel button')].find(e=>e.textContent==='협업모드 중지').click();",
  );
  await until(b, "!new URL(location.href).searchParams.has('room')");
  await until(second, "!new URL(location.href).searchParams.has('room')");
  assert.equal(
    await b.evaluate(
      "!!document.querySelector('iframe').contentDocument.querySelector('#ui-node')",
    ),
    true,
  );
  assert.equal(
    await second.evaluate(
      "!!document.querySelector('iframe').contentDocument.querySelector('#ui-node')",
    ),
    true,
  );
  assert.equal(
    await b.evaluate(
      `sessionStorage.getItem('sb-room-owner:'+${JSON.stringify(roomId)})`,
    ),
    null,
  );
  assert.equal(
    await run(
      b,
      `const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('screen-baker-collaboration-mock',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});return await new Promise(resolve=>{const r=db.transaction('rooms').objectStore('rooms').get(${JSON.stringify(roomId)});r.onsuccess=()=>resolve(r.result===undefined)});`,
    ),
    true,
  );
  await second.send('Page.navigate', { url: oldLink });
  await enterPassword(second, 'sample password');
  await until(
    second,
    "document.querySelector('.collaboration-connection')?.textContent.includes('연결 실패')",
  );
});
