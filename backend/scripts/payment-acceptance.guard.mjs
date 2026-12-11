import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import dns from 'node:dns';
import dgram from 'node:dgram';
import childProcess from 'node:child_process';

import {
    syncBuiltinESMExports,
} from 'node:module';

let forbiddenAttempts = 0;

function forbidden() {
    forbiddenAttempts++;

    throw new Error(
        'External connections are forbidden in payment acceptance tests.'
    );
}

globalThis.fetch = forbidden;

net.connect = forbidden;
net.createConnection = forbidden;
net.Socket.prototype.connect = forbidden;

tls.connect = forbidden;

http.request = forbidden;
http.get = forbidden;

https.request = forbidden;
https.get = forbidden;

http2.connect = forbidden;

dns.lookup = forbidden;
dns.resolve = forbidden;
dns.promises.lookup = forbidden;
dns.promises.resolve = forbidden;

dgram.createSocket = forbidden;

childProcess.spawn = forbidden;
childProcess.spawnSync = forbidden;
childProcess.exec = forbidden;
childProcess.execSync = forbidden;
childProcess.execFile = forbidden;
childProcess.execFileSync = forbidden;
childProcess.fork = forbidden;

syncBuiltinESMExports();

process.once('exit', () => {
    if (forbiddenAttempts > 0) {
        console.error(
            'FORBIDDEN_EXTERNAL_CONNECTION_ATTEMPTS=' +
            forbiddenAttempts
        );

        process.exitCode = 1;
    }
});

console.log('OFFLINE_NETWORK_GUARD_ACTIVE=true');