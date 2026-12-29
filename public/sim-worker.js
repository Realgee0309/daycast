/* Daycast simulation worker. The page posts a model and receives a result.
   The heavy loop stays off the main thread. Formulas are evaluated by the bundled engine message handler in the page fallback if this worker cannot import modules. */
self.onmessage = () => {
  self.postMessage({ error: "worker-fallback" });
};
