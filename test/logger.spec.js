/**
 * Tests for logging system.
 * @file logger.spec.js
 */

'use strict';

const _ = require('lodash');
const chai = require('chai');
const EventEmitter = require('events').EventEmitter;
const fs = require('fs');
const os = require('os');
const path = require('path');
const util = require('util');
chai.should();

const Log = require('./../lib/logger');

describe('logger', () => {
  describe('#Log', () => {
    it('should return a Log instance with correct default options', () => {
      const log = new Log();
      log.should.be.instanceof(EventEmitter);
      log.should.have.property('exitOnError', true);
      log.transports.should.have.lengthOf(1);
      log.transports[0].should.be.instanceof(EventEmitter);
      log.transports[0].should.have.property('level', 'warn');
      _.forEach(['error', 'warn', 'info', 'verbose', 'debug', 'silly'], level => {
        log[level].should.be.a('function');
      });
    });

    it('should return a Log instance with custom logLevelConsole', () => {
      const log = new Log({logLevelConsole: 'info'});
      log.transports[0].should.have.property('level', 'info');
    });

    it('should return a Log instance with custom integer logLevelConsole', () => {
      const logLevels = {
        '0': 'error',
        '1': 'warn',
        '2': 'info',
        '3': 'verbose',
        '4': 'debug',
        '5': 'silly',
      };
      _.forEach(logLevels, (word, num) => {
        const log = new Log({logLevelConsole: _.toInteger(num)});
        log.transports[0].should.have.property('level', word);
      });
    });

    it('should create a log directory and file transports if logDir specified', () => {
      const logDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-logs-')), 'logz');
      const log = new Log({logDir, logLevel: 'warn'});
      fs.existsSync(logDir).should.be.true;
      _.map(log.transports.slice(1), 'filename').should.deep.equal(['lando-error.log', 'lando.log']);
      _.forEach(log.transports.slice(1), transport => transport.should.have.property('level', 'warn'));
    });

    it('should mask sanitized keys of object args and keep the rest', done => {
      const log = new Log({logLevelConsole: 'info'});
      log.alsoSanitize(/_pass$/);
      log.transports[0].log = (info, next) => {
        info.message.should.equal(`hello world ${util.inspect({token: '****', db_pass: '****', other: 'x'})}`);
        next();
        done();
      };
      log.info('hello %s', 'world', {token: 't', db_pass: 'p', other: 'x'});
    });

    it('should mask secrets in lists and through the debug shim', () => {
      const log = new Log({logLevelConsole: 'info'});
      const circular = {items: [{token: 'secret', name: 'me'}]};
      circular.self = circular;
      const masked = log.sanitize(circular);
      masked.items.should.deep.equal([{token: '****', name: 'me'}]);
      masked.self.should.equal(masked);
      circular.items[0].token.should.equal('secret');

      const messages = [];
      const debugShim = require('../utils/debug-shim');
      const write = process.stdout.write;
      const writeError = process.stderr.write;
      process.stdout.write = process.stderr.write = message => messages.push(String(message));
      try {
        debugShim(new Log({logLevelConsole: 'debug'}))('config %o', {'//npm.example.com/:_authToken': 'secret'});
      } finally {
        process.stdout.write = write;
        process.stderr.write = writeError;
      }
      messages.join('').should.include('****');
      messages.join('').should.not.include('secret');
    });

    it('should keep logging through the original logger from a deep clone', () => {
      const log = new Log({logLevelConsole: 'info'});
      const messages = [];
      log.transports[0].log = (info, next) => {
        messages.push(info.message);
        next();
      };
      log.on('error', error => messages.push(error.code));
      _.cloneDeep({log}).log.info('from clone');
      log.info('from original');
      messages.should.deep.equal(['from clone', 'from original']);
    });
  });
});
