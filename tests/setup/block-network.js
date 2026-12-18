import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

/*
 * Bloquea cualquier conexión de red que no sea local.
 *
 * Las pruebas deben usar mocks para SharePoint, Microsoft Graph y correo.
 * Si algún código intenta salir a Internet por error, esta guardia lanza un
 * error claro en lugar de permitir la conexión.
 */

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function getHost(args) {
  const [first, second] = args;

  if (typeof first === 'string') {
    try {
      return new URL(first).hostname;
    } catch {
      return null;
    }
  }

  if (first instanceof URL) return first.hostname;

  if (first && typeof first === 'object') {
    return first.host || first.hostname || null;
  }

  if (typeof first === 'number' && typeof second === 'string') {
    return second;
  }

  return null;
}

function blockExternal(original, label) {
  return function blocked(...args) {
    const host = getHost(args);

    if (host && !ALLOWED_HOSTS.has(host)) {
      throw new Error(
        `[TEST BLOCK] Conexión externa bloqueada (${label} -> ${host}).\n` +
        'Las pruebas deben usar mocks para SharePoint, Microsoft Graph y correo.'
      );
    }

    return original.apply(this, args);
  };
}

http.request = blockExternal(http.request, 'http.request');
https.request = blockExternal(https.request, 'https.request');
net.connect = blockExternal(net.connect, 'net.connect');
net.createConnection = blockExternal(net.createConnection, 'net.createConnection');
tls.connect = blockExternal(tls.connect, 'tls.connect');

if (typeof globalThis.fetch === 'function') {
  globalThis.fetch = async () => {
    throw new Error(
      '[TEST BLOCK] fetch() está bloqueado en las pruebas. ' +
      'Usa mocks para SharePoint, Microsoft Graph y correo.'
    );
  };
}
