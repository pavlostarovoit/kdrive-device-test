import { steps } from '/scenario.js';
self.addEventListener('message', (event) => {
  const { step, args } = event.data;
  event.waitUntil(steps[step](...args).then(
    (value) => event.ports[0].postMessage({ value }),
    (error) => event.ports[0].postMessage({ error: String(error?.stack ?? error) }),
  ));
});
