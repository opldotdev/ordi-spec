(() => {
  "use strict";
  const send = postMessage.bind(globalThis);
  const listen = addEventListener.bind(globalThis);
  const lock = (target, name, value) => Object.defineProperty(target, name, {
    value, writable: false, configurable: false
  });
  if (typeof RTCPeerConnection !== "undefined" || typeof webkitRTCPeerConnection !== "undefined") {
    send("EWebKit exposed peer connections in the code worker.");
    return;
  }
  for (const name of [
    "fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource",
    "RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection",
    "RTCIceTransport", "RTCDtlsTransport", "RTCSctpTransport", "RTCDataChannel",
    "Worker", "SharedWorker", "importScripts", "navigator", "localStorage", "sessionStorage",
    "indexedDB", "caches", "BroadcastChannel", "MessageChannel", "postMessage", "close"
  ]) {
    for (let target = Object.getPrototypeOf(globalThis); target; target = Object.getPrototypeOf(target)) {
      if (Object.hasOwn(target, name)) lock(target, name, undefined);
    }
    lock(globalThis, name, undefined);
  }

  const compileExpression = Function;
  const compileStatements = Object.getPrototypeOf(async function () {}).constructor;
  const Syntax = SyntaxError;
  const ErrorType = Error;
  const PromiseType = Promise;
  const reject = Promise.reject.bind(Promise);
  const stringify = JSON.stringify;
  const parse = JSON.parse;
  const slice = Function.call.bind(String.prototype.slice);
  const getDepth = Function.call.bind(WeakMap.prototype.get);
  const setDepth = Function.call.bind(WeakMap.prototype.set);
  const WeakMapType = WeakMap;
  const buffer = new Uint8Array(__ORDI_MAX_RESULT_BYTES__);
  const encoder = new TextEncoder();
  const encode = encoder.encodeInto.bind(encoder);
  const fits = (text, limit) => {
    if (text.length > limit) return false;
    const { read, written } = encode(text, buffer);
    return read === text.length && written <= limit;
  };

  const boundedJSON = (value, limit) => {
    const depths = new WeakMapType();
    let remaining = limit;
    const text = stringify(value, function (key, item) {
      remaining -= 1 + key.length + (typeof item === "string" ? item.length : 0);
      if (remaining < 0) throw new ErrorType("JSON exceeds the byte budget.");
      const depth = (getDepth(depths, this) || 0) + 1;
      if (item !== null && typeof item === "object") {
        if (depth > __ORDI_MAX_DEPTH__) throw new ErrorType("JSON exceeds the depth budget.");
        setDepth(depths, item, depth);
      }
      return item;
    });
    if (typeof text !== "string") throw new ErrorType("Return plain JSON values.");
    if (!fits(text, limit)) throw new ErrorType("JSON exceeds the byte budget.");
    return text;
  };

  let started = false;
  let calls = 0;
  let ended = false;
  const pending = Object.create(null);
  const finish = (packet) => {
    if (ended) return;
    ended = true;
    send(packet);
  };
  const fail = (error) => {
    let message = "The code threw a value without a readable message.";
    try {
      const detail = typeof error === "string" ? error : error?.message;
      if (typeof detail === "string") message = slice(detail, 0, 500);
    } catch {
      message = "The code's error message could not be read.";
    }
    finish("E" + message);
  };
  const waiting = Object.create(null);
  let waitHead = 0;
  let waitTail = 0;
  let inFlight = 0;
  // Calls past the in-flight limit wait their turn; every call is still made.
  const dispatch = (entry) => {
    const id = ++calls;
    inFlight++;
    pending[id] = { resolve: entry.resolve, reject: entry.reject };
    send('Q{"method":' + stringify(entry.method) + ',"id":' + id + ',"args":' + entry.payload + "}");
  };
  const call = (method, args) => {
    if (ended) return reject(new ErrorType("This code run has ended."));
    let payload;
    try {
      payload = boundedJSON(args, __ORDI_MAX_REQUEST_BYTES__ - 256);
    } catch (error) {
      fail(error);
      return reject(error);
    }
    if (ended) return reject(new ErrorType("This code run has ended."));
    return new PromiseType((resolve, reject) => {
      const entry = { method, payload, resolve, reject };
      if (inFlight < __ORDI_MAX_IN_FLIGHT__) dispatch(entry);
      else waiting[waitTail++] = entry;
    });
  };
  __ORDI_BINDINGS__

  let logs = "";
  let logCount = 0;
  const capture = (prefix) => (...values) => {
    if (logCount >= __ORDI_MAX_LOG_LINES__ || ended) return;
    let line = prefix;
    try {
      for (let i = 0; i < values.length && line.length < __ORDI_MAX_LOG_LINE_CHARS__; i++) {
        const value = values[i];
        const shown = typeof value === "string" ? value : boundedJSON(value, __ORDI_MAX_REQUEST_BYTES__);
        line = slice(line + (i === 0 ? "" : " ") + slice(shown, 0, __ORDI_MAX_LOG_LINE_CHARS__), 0, __ORDI_MAX_LOG_LINE_CHARS__);
      }
      const next = logs + (logCount === 0 ? "" : ",") + stringify(line);
      if (!fits(next, __ORDI_MAX_RESULT_BYTES__)) throw new ErrorType("Console exceeds the byte budget.");
      logs = next;
      logCount++;
    } catch (error) {
      fail(error);
      throw error;
    }
  };
  lock(globalThis, "console", Object.freeze({
    log: capture(""), info: capture(""), debug: capture(""), warn: capture("[warn] "), error: capture("[error] ")
  }));

  const run = async (source) => {
    try {
      let compiled;
      let expression = true;
      try {
        compiled = compileExpression('return (' + source + '\n);');
      } catch (error) {
        if (!(error instanceof Syntax)) throw error;
        expression = false;
        compiled = compileStatements(source);
      }
      const value = compiled();
      const result = await (expression && typeof value === "function" ? value() : value);
      if (ended) return;
      const packet = 'R{"result":' + boundedJSON(result === undefined ? null : result, __ORDI_MAX_RESULT_BYTES__)
        + ',"logs":[' + logs + "]}";
      if (!fits(packet, __ORDI_MAX_RESULT_BYTES__)) throw new ErrorType("Result and console exceed the byte budget.");
      finish(packet);
    } catch (error) {
      fail(error);
    }
  };
  listen("message", (event) => {
    if (!event.isTrusted || ended) return;
    if (!started) {
      started = true;
      run(event.data);
      return;
    }
    const { id, answer, error } = event.data;
    const call = pending[id];
    delete pending[id];
    inFlight--;
    if (waitHead < waitTail) {
      const next = waiting[waitHead];
      delete waiting[waitHead++];
      dispatch(next);
    }
    if (error !== null) {
      call.reject(new ErrorType(error));
    } else {
      try {
        call.resolve(parse(answer));
      } catch {
        call.reject(new ErrorType("The wallet's answer was not valid JSON."));
      }
    }
  });
})();
