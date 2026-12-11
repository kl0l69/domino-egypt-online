/* ============================================================
   net.js — الاتصال أونلاين (WebRTC عن طريق PeerJS)
   ============================================================ */
(function (global) {
  'use strict';

  var PREFIX = 'anaconda-domino-';
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' }
    ]
  };

  function makeCode(n) {
    var s = '';
    for (var i = 0; i < n; i++) s += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length));
    return s;
  }

  function describe(err) {
    var type = err && err.type;
    if (type === 'peer-unavailable') return 'الغرفة مش موجودة — راجع الكود';
    if (type === 'unavailable-id') return 'الكود محجوز، جرّب تاني';
    if (type === 'network') return 'مفيش اتصال بالإنترنت';
    if (type === 'server-error') return 'سيرفر الاتصال مش متاح دلوقتي — جرّب تاني';
    if (type === 'browser-incompatible') return 'المتصفح ده مش بيدعم الاتصال المباشر';
    if (type === 'webrtc') return 'الاتصال اتقطع — جرّب تدخل تاني';
    return 'حصلت مشكلة في الاتصال';
  }

  function loadPeer(ok, fail) {
    if (global.Peer) { ok(); return; }
    var s = document.createElement('script');
    s.src = 'lib/peerjs.min.js';
    s.async = true;
    s.onload = function () {
      if (global.Peer) ok();
      else fail('مكتبة الاتصال مش متاحة');
    };
    s.onerror = function () {
      fail('محتاج نت أول مرة عشان تحمّل مكتبة الاتصال');
    };
    document.head.appendChild(s);
  }

  var handlers = {};

  function on(evt, fn) {
    (handlers[evt] || (handlers[evt] = [])).push(fn);
  }
  function emit(evt) {
    var args = Array.prototype.slice.call(arguments, 1);
    (handlers[evt] || []).forEach(function (fn) {
      try { fn.apply(null, args); } catch (e) { if (global.console) console.error(e); }
    });
  }

  var Net = {
    role: null,
    code: null,
    peer: null,
    conns: [],
    hostConn: null,
    on: on,

    host: function () {
      loadPeer(function () {
        var attempts = 0;
        function attempt() {
          attempts++;
          var code = makeCode(5);
          var peer;
          try {
            peer = new global.Peer(PREFIX + code, { debug: 0, config: ICE });
          } catch (e) {
            emit('error', 'المتصفح مش بيدعم الاتصال المباشر');
            return;
          }
          var opened = false;

          peer.on('open', function () {
            opened = true;
            Net.role = 'host';
            Net.code = code;
            Net.peer = peer;
            Net.conns = [];
            emit('open', code);
          });

          peer.on('connection', function (conn) {
            conn.on('open', function () {
              Net.conns.push(conn);
              conn.on('data', function (msg) {
                if (!msg || !msg.t) return;
                if (msg.t === 'join') emit('join', conn, msg);
                else emit('clientdata', conn, msg);
              });
              conn.on('close', function () {
                Net.conns = Net.conns.filter(function (c) { return c !== conn; });
                emit('leave', conn);
              });
              conn.on('error', function () {
                Net.conns = Net.conns.filter(function (c) { return c !== conn; });
                emit('leave', conn);
              });
            });
          });

          peer.on('error', function (err) {
            if (!opened && err && (err.type === 'unavailable-id') && attempts < 5) {
              try { peer.destroy(); } catch (e) { /* ignore */ }
              setTimeout(attempt, 250);
              return;
            }
            emit('error', describe(err));
          });

          peer.on('disconnected', function () {
            try { peer.reconnect(); } catch (e) { /* ignore */ }
          });
        }
        attempt();
      }, function (msg) { emit('error', msg); });
    },

    join: function (code) {
      code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (!code) { emit('error', 'اكتب كود الغرفة'); return; }
      loadPeer(function () {
        var peer;
        try {
          peer = new global.Peer({ debug: 0, config: ICE });
        } catch (e) {
          emit('error', 'المتصفح مش بيدعم الاتصال المباشر');
          return;
        }
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          emit('error', 'مقدرناش نوصل للغرفة — راجع الكود والاتصال');
          try { peer.destroy(); } catch (e) { /* ignore */ }
        }, 16000);

        peer.on('open', function () {
          var conn = peer.connect(PREFIX + code, { reliable: true });
          conn.on('open', function () {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            Net.role = 'client';
            Net.peer = peer;
            Net.hostConn = conn;
            Net.code = code;
            conn.on('data', function (msg) { emit('serverdata', msg); });
            conn.on('close', function () { emit('close'); });
            emit('open', code, conn);
          });
          conn.on('error', function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            emit('error', describe(err));
          });
        });

        peer.on('error', function (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          emit('error', describe(err));
        });

        peer.on('close', function () { emit('close'); });
      }, function (msg) { emit('error', msg); });
    },

    sendTo: function (conn, msg) {
      if (!conn) return;
      try { if (conn.open) conn.send(msg); } catch (e) { /* ignore */ }
    },

    broadcast: function (msg) {
      Net.conns.forEach(function (c) { Net.sendTo(c, msg); });
    },

    close: function () {
      Net.conns.forEach(function (c) { try { c.close(); } catch (e) { /* ignore */ } });
      Net.conns = [];
      if (Net.peer) { try { Net.peer.destroy(); } catch (e) { /* ignore */ } }
      Net.peer = null;
      Net.hostConn = null;
      Net.role = null;
      Net.code = null;
    }
  };

  Net.makeCode = makeCode;
  global.Net = Net;
})(window);
