// Defense-in-depth for Node processes in the lab, not a system/network sandbox.
'use strict';
const net = require('node:net');
const local = host => host === '127.0.0.1' || host === '::1';
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const values = Array.isArray(args[0]) ? args[0] : args;
  const opts = values[0];
  const host = opts && typeof opts === 'object' ? opts.host ?? opts.hostname : values[1];
  if (!local(host)) throw Error('Connessione non loopback bloccata dal laboratorio');
  return Reflect.apply(connect, this, args);
};
const fetchOriginal = globalThis.fetch;
globalThis.fetch = function (input, init) {
  const url = new URL(input?.url ?? input);
  if (!local(url.hostname)) throw Error('HTTP non loopback bloccato dal laboratorio');
  return fetchOriginal(input,{...init,redirect:'error'});
};
