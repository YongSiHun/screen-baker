import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
/** 테스트별 브라우저 프로필과 디버깅 포트를 격리한다. */
export async function browser({
  profileName = 'design-browser',
  port = 9347,
} = {}) {
  const profile = new URL(
    '../.verification/' + profileName + '/',
    import.meta.url,
  ).pathname.replace(/^\/([A-Z]:)/, '$1');
  await mkdir(profile, { recursive: true });
  const executable =
    process.env.EDGE_PATH ||
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--in-process-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true },
  );
  const keepAlive = setInterval(() => {}, 1000);
  let startupError;
  child.on('error', (error) => {
    startupError = error;
  });
  let target;

  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const targets = await (
        await fetch('http://127.0.0.1:' + port + '/json')
      ).json();
      target = targets.find((item) => item.type === 'page');

      if (target) {
        break;
      }
    } catch {
      /* Browser is starting. */
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const isTarget1 = !target;

  if (isTarget1) {
    clearInterval(keepAlive);
    child.kill();
    throw (
      startupError ||
      new Error(
        'Headless browser unavailable. Set EDGE_PATH to a Chromium executable.',
      )
    );
  }

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const pending = new Map();
  const events = [];
  let sequence = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const waiter = pending.get(message.id);

    const isMessageMethod2 = message.method;

    if (isMessageMethod2) {
      events.push(message);
    }

    const isWaiter3 = !waiter;

    if (isWaiter3) {
      return;
    }

    pending.delete(message.id);
    clearTimeout(waiter.timeout);

    const isMessageError4 = message.error;

    if (isMessageError4) {
      waiter.reject(new Error(message.error.message));

      return;
    }

    waiter.resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Browser command timed out: ' + method));
      }, 20000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });

    const isResponseExceptionDetails5 = response.exceptionDetails;

    if (isResponseExceptionDetails5) {
      throw new Error(
        response.exceptionDetails.exception?.description ||
          response.exceptionDetails.text,
      );
    }

    return response.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  return {
    send,
    evaluate,
    events,
    close: async () => {
      await send('Browser.close').catch(() => {});
      socket.close();
      child.kill();
      clearInterval(keepAlive);
      pending.forEach(({ timeout }) => clearTimeout(timeout));
    },
  };
}
