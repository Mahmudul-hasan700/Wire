/* eslint-disable @typescript-eslint/no-unused-vars */
/* Wire script sandbox. Runs in a dedicated Web Worker (no DOM, no localStorage),
 * is terminated by the host on timeout, and is served with a CSP that forbids
 * all network access (see next.config.ts). Network-capable globals are also
 * removed below as defense in depth. */
"use strict";
(function () {
  var post = self.postMessage.bind(self);

  var BLOCKED = [
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "indexedDB",
    "caches",
    "importScripts",
    "BroadcastChannel",
    "SharedWorker",
    "Worker",
    "WebTransport",
  ];

  function lockdown() {
    var obj = self;
    while (obj) {
      BLOCKED.forEach(function (name) {
        try {
          if (Object.prototype.hasOwnProperty.call(obj, name)) {
            Object.defineProperty(obj, name, {
              value: undefined,
              configurable: true,
              writable: true,
            });
          }
        } catch (e) {
          /* non-configurable: CSP still blocks it */
        }
      });
      obj = Object.getPrototypeOf(obj);
    }
  }

  function jsType(v) {
    if (v === null) return "null";
    if (Array.isArray(v)) return "array";
    return typeof v;
  }

  function fmt(v) {
    if (typeof v === "string") return JSON.stringify(v);
    if (v === undefined) return "undefined";
    try {
      var s = JSON.stringify(v);
      return s === undefined
        ? String(v)
        : s.length > 300
          ? s.slice(0, 300) + "…"
          : s;
    } catch (e) {
      return String(v);
    }
  }

  function deepEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (
      typeof a !== "object" ||
      typeof b !== "object" ||
      a === null ||
      b === null
    )
      return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a),
      kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every(function (k) {
      return (
        Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k])
      );
    });
  }

  function getPath(obj, path) {
    var parts = String(path)
      .replace(/\[(\d+)\]/g, ".$1")
      .split(".")
      .filter(Boolean);
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined || !(parts[i] in Object(cur)))
        return { found: false };
      cur = cur[parts[i]];
    }
    return { found: true, value: cur };
  }

  function isType(v, t) {
    if (t === "integer") return Number.isInteger(v);
    if (t === "number") return typeof v === "number" && Number.isFinite(v);
    return jsType(v) === t;
  }

  // Small JSON-Schema subset: type, enum, properties, required, additionalProperties:false,
  // items, minItems, maxItems, minLength, maxLength, pattern, minimum, maximum.
  function validateSchema(value, schema, path, errors) {
    if (!schema || typeof schema !== "object") return;
    if (
      schema.enum &&
      !schema.enum.some(function (x) {
        return deepEqual(x, value);
      })
    )
      errors.push(path + ": not one of the allowed values");
    if (schema.type) {
      var types = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (
        !types.some(function (t) {
          return isType(value, t);
        })
      ) {
        errors.push(
          path + ": expected " + types.join("|") + ", got " + jsType(value),
        );
        return;
      }
    }
    if (jsType(value) === "object") {
      (schema.required || []).forEach(function (k) {
        if (!(k in value))
          errors.push(path + "." + k + ": required property missing");
      });
      var props = schema.properties || {};
      Object.keys(props).forEach(function (k) {
        if (k in value)
          validateSchema(value[k], props[k], path + "." + k, errors);
      });
      if (schema.additionalProperties === false) {
        Object.keys(value).forEach(function (k) {
          if (!(k in props))
            errors.push(path + "." + k + ": unexpected property");
        });
      }
    }
    if (Array.isArray(value)) {
      if (typeof schema.minItems === "number" && value.length < schema.minItems)
        errors.push(path + ": fewer than " + schema.minItems + " items");
      if (typeof schema.maxItems === "number" && value.length > schema.maxItems)
        errors.push(path + ": more than " + schema.maxItems + " items");
      if (schema.items)
        value.forEach(function (item, i) {
          validateSchema(item, schema.items, path + "[" + i + "]", errors);
        });
    }
    if (typeof value === "string") {
      if (
        typeof schema.minLength === "number" &&
        value.length < schema.minLength
      )
        errors.push(path + ": shorter than " + schema.minLength);
      if (
        typeof schema.maxLength === "number" &&
        value.length > schema.maxLength
      )
        errors.push(path + ": longer than " + schema.maxLength);
      if (schema.pattern && !new RegExp(schema.pattern).test(value))
        errors.push(path + ": does not match pattern " + schema.pattern);
    }
    if (typeof value === "number") {
      if (typeof schema.minimum === "number" && value < schema.minimum)
        errors.push(path + ": below minimum " + schema.minimum);
      if (typeof schema.maximum === "number" && value > schema.maximum)
        errors.push(path + ": above maximum " + schema.maximum);
    }
  }

  function makeExpect(actual, negate) {
    function check(pass, msg, negMsg) {
      if (negate ? pass : !pass) throw new Error(negate ? negMsg : msg);
    }
    var m = {
      toBe: function (e) {
        check(
          Object.is(actual, e),
          "Expected " + fmt(actual) + " to be " + fmt(e),
          "Expected " + fmt(actual) + " not to be " + fmt(e),
        );
      },
      toEqual: function (e) {
        check(
          deepEqual(actual, e),
          "Expected " + fmt(actual) + " to equal " + fmt(e),
          "Expected " + fmt(actual) + " not to equal " + fmt(e),
        );
      },
      toContain: function (e) {
        var ok =
          typeof actual === "string"
            ? actual.indexOf(String(e)) !== -1
            : Array.isArray(actual) &&
              actual.some(function (x) {
                return deepEqual(x, e);
              });
        check(
          ok,
          "Expected " + fmt(actual) + " to contain " + fmt(e),
          "Expected " + fmt(actual) + " not to contain " + fmt(e),
        );
      },
      toMatch: function (re) {
        var rx =
          Object.prototype.toString.call(re) === "[object RegExp]"
            ? re
            : new RegExp(String(re));
        check(
          typeof actual === "string" && rx.test(actual),
          "Expected " + fmt(actual) + " to match " + rx,
          "Expected " + fmt(actual) + " not to match " + rx,
        );
      },
      toHaveProperty: function (path, value) {
        var r = getPath(actual, path);
        var ok = r.found && (arguments.length < 2 || deepEqual(r.value, value));
        check(
          ok,
          "Expected value to have property " +
            fmt(path) +
            (arguments.length > 1 ? " equal to " + fmt(value) : ""),
          "Expected value not to have property " + fmt(path),
        );
      },
      toHaveLength: function (n) {
        var len = actual && actual.length;
        check(
          len === n,
          "Expected length " + fmt(len) + " to be " + n,
          "Expected length not to be " + n,
        );
      },
      toBeGreaterThan: function (n) {
        check(
          actual > n,
          "Expected " + fmt(actual) + " to be greater than " + n,
          "Expected " + fmt(actual) + " not to be greater than " + n,
        );
      },
      toBeGreaterThanOrEqual: function (n) {
        check(
          actual >= n,
          "Expected " + fmt(actual) + " to be ≥ " + n,
          "Expected " + fmt(actual) + " not to be ≥ " + n,
        );
      },
      toBeLessThan: function (n) {
        check(
          actual < n,
          "Expected " + fmt(actual) + " to be less than " + n,
          "Expected " + fmt(actual) + " not to be less than " + n,
        );
      },
      toBeLessThanOrEqual: function (n) {
        check(
          actual <= n,
          "Expected " + fmt(actual) + " to be ≤ " + n,
          "Expected " + fmt(actual) + " not to be ≤ " + n,
        );
      },
      toBeOneOf: function (list) {
        check(
          list.some(function (x) {
            return deepEqual(x, actual);
          }),
          "Expected " + fmt(actual) + " to be one of " + fmt(list),
          "Expected " + fmt(actual) + " not to be one of " + fmt(list),
        );
      },
      toBeDefined: function () {
        check(
          actual !== undefined,
          "Expected value to be defined",
          "Expected value to be undefined",
        );
      },
      toBeUndefined: function () {
        check(
          actual === undefined,
          "Expected " + fmt(actual) + " to be undefined",
          "Expected value not to be undefined",
        );
      },
      toBeNull: function () {
        check(
          actual === null,
          "Expected " + fmt(actual) + " to be null",
          "Expected value not to be null",
        );
      },
      toBeTruthy: function () {
        check(
          !!actual,
          "Expected " + fmt(actual) + " to be truthy",
          "Expected " + fmt(actual) + " not to be truthy",
        );
      },
      toBeFalsy: function () {
        check(
          !actual,
          "Expected " + fmt(actual) + " to be falsy",
          "Expected " + fmt(actual) + " not to be falsy",
        );
      },
      toMatchSchema: function (schema) {
        var errors = [];
        validateSchema(actual, schema, "$", errors);
        check(
          errors.length === 0,
          "Schema mismatch: " + errors.slice(0, 5).join("; "),
          "Expected value not to match the schema",
        );
      },
    };
    if (!negate)
      Object.defineProperty(m, "not", {
        get: function () {
          return makeExpect(actual, true);
        },
      });
    return m;
  }

  async function run(data) {
    var logs = [],
      tests = [],
      pending = [];
    var envMap = Object.create(null);
    Object.keys(data.env || {}).forEach(function (k) {
      envMap[k] = data.env[k];
    });
    var patch = {},
      removed = [];

    var env = {
      get: function (k) {
        return envMap[k];
      },
      set: function (k, v) {
        envMap[k] = String(v);
        patch[k] = String(v);
        var i = removed.indexOf(k);
        if (i >= 0) removed.splice(i, 1);
      },
      unset: function (k) {
        delete envMap[k];
        delete patch[k];
        if (removed.indexOf(k) === -1) removed.push(k);
      },
    };

    function logger(level) {
      return function () {
        logs.push({
          level: level,
          message: Array.prototype.slice
            .call(arguments)
            .map(function (a) {
              return typeof a === "string" ? a : fmt(a);
            })
            .join(" ")
            .slice(0, 2000),
        });
      };
    }
    var consoleObj = {
      log: logger("log"),
      info: logger("log"),
      warn: logger("error"),
      error: logger("error"),
    };

    function test(description, fn) {
      var passed = { description: String(description), passed: true };
      var idx = tests.push(passed) - 1;
      try {
        var r = fn();
        if (r && typeof r.then === "function") {
          pending.push(
            r.then(
              function () {},
              function (err) {
                tests[idx] = {
                  description: String(description),
                  passed: false,
                  error: err && err.message ? err.message : String(err),
                };
              },
            ),
          );
        }
      } catch (err) {
        tests[idx] = {
          description: String(description),
          passed: false,
          error: err && err.message ? err.message : String(err),
        };
      }
    }

    var response;
    if (data.kind === "test" && data.response) {
      var r = data.response;
      var lower = Object.create(null);
      Object.keys(r.headers || {}).forEach(function (k) {
        lower[k.toLowerCase()] = r.headers[k];
      });
      response = {
        status: r.status,
        statusText: r.statusText,
        ok: r.ok,
        headers: r.headers,
        body: r.body,
        durationMs: r.durationMs,
        text: function () {
          return r.body;
        },
        json: function () {
          try {
            return JSON.parse(r.body);
          } catch (e) {
            throw new Error("Response body is not valid JSON");
          }
        },
        header: function (name) {
          return lower[String(name).toLowerCase()];
        },
      };
    }

    var error;
    try {
      var AsyncFunction = Object.getPrototypeOf(
        async function () {},
      ).constructor;
      var fn = new AsyncFunction(
        "env",
        "console",
        "test",
        "expect",
        "response",
        '"use strict";\n' + data.script,
      );
      await fn(
        env,
        consoleObj,
        test,
        function (actual) {
          return makeExpect(actual, false);
        },
        response,
      );
      await Promise.all(pending);
    } catch (err) {
      error = err && err.message ? err.message : String(err);
    }
    return {
      logs: logs,
      tests: tests,
      error: error,
      envPatch: patch,
      envRemoved: removed,
    };
  }

  self.onmessage = function (e) {
    lockdown();
    self.onmessage = null;
    run(e.data).then(
      function (result) {
        post({ type: "done", result: result });
      },
      function (err) {
        post({
          type: "done",
          result: {
            logs: [],
            tests: [],
            error: String(err && err.message ? err.message : err),
          },
        });
      },
    );
  };
})();
