/* eefecks Godot export — lays a sound out as Godot files and writes them into a project folder.
   layout() and tres() are plain functions that also run in Node; the folder half needs a Chromium browser. */
(function (root) {
  'use strict';
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* One subfolder per sound. One-shots: name_01.wav, name_02.wav… plus name.tres, an AudioStreamRandomizer over them.
     Loops: a single name.wav, whose loop points Godot reads on import. */
  function layout(name, wavs, loop) {
    if (loop) return { dir: name, wavs: [{ name: name + '.wav', data: wavs[0] }], tres: null };
    return { dir: name, wavs: wavs.map(function (d, i) { return { name: name + '_' + pad(i + 1) + '.wav', data: d }; }), tres: name + '.tres' };
  }
  function base(p) { return p.split('/').pop(); }
  function isTake(name, file) { return file.indexOf(name + '_') === 0 && /^\d+\.wav$/.test(file.slice(name.length + 1)); }

  /* The randomizer resource for these takes. Given the text of an existing one, everything set in Godot survives: its uid,
     pitch and volume randomness, weights, and streams added by hand. Returns { text, changed }, or null if the existing
     file is something else and must not be touched. */
  function tres(name, files, old) {
    if (old == null) return {
      changed: true,
      text: '[gd_resource type="AudioStreamRandomizer" format=3]\n\n' +
        files.map(function (f, i) { return '[ext_resource type="AudioStream" path="' + f + '" id="take_' + pad(i + 1) + '"]\n'; }).join('') +
        '\n[resource]\nstreams_count = ' + files.length + '\n' +
        files.map(function (f, i) { return 'stream_' + i + '/stream = ExtResource("take_' + pad(i + 1) + '")\n'; }).join('')
    };
    old = old.replace(/\r\n/g, '\n');
    var at = old.search(/^\[resource\]/m);
    if (at < 0 || !/^\s*\[gd_resource[^\n]*\btype="AudioStreamRandomizer"/.test(old)) return null;
    var head = old.slice(0, at), ext = {}, props = [], streams = [], m, re = /^\[ext_resource[^\n]*\]$/gm;
    while ((m = re.exec(head))) {
      var id = / id="([^"]*)"/.exec(m[0]), path = / path="([^"]*)"/.exec(m[0]);
      if (id && path) ext[id[1]] = { line: m[0], file: base(path[1]) };
    }
    old.slice(at).split('\n').slice(1).forEach(function (l) {
      var s = /^stream_(\d+)\/(\w+) = (.*)$/.exec(l);
      if (s) (streams[+s[1]] = streams[+s[1]] || {})[s[2]] = s[3];
      else if (/^streams_count = /.test(l)) return;
      else props.push(l);
    });
    var have = {}, dropped = false;
    var keep = streams.filter(Boolean).filter(function (s) {
      var r = /^ExtResource\("([^"]*)"\)$/.exec(s.stream || ''), e = r && ext[r[1]];
      if (!e || !isTake(name, e.file)) return true;
      if (files.indexOf(e.file) >= 0) { have[e.file] = true; return true; }
      dropped = true; head = head.replace(e.line + '\n', ''); return false;
    });
    var add = files.filter(function (f) { return !have[f]; });
    if (!add.length && !dropped) return { text: old, changed: false };
    var lines = add.map(function (f) {
      var id = 'take_' + /(\d+)\.wav$/.exec(f)[1]; while (ext[id]) id += '_';
      ext[id] = { file: f }; keep.push({ stream: 'ExtResource("' + id + '")' });
      return '[ext_resource type="AudioStream" path="' + f + '" id="' + id + '"]\n';
    }).join('');
    // external resources must come before any sub-resources
    var nl = head.indexOf('\n') + 1, body = head.slice(nl).replace(/^\n+/, '');
    head = head.slice(0, nl).replace(/ load_steps=\d+/, '') + '\n' + lines + body;
    while (props.length && !props[props.length - 1].trim()) props.pop();
    return {
      changed: true,
      text: head.replace(/\n*$/, '\n\n') + '[resource]\n' + props.map(function (p) { return p + '\n'; }).join('') + 'streams_count = ' + keep.length + '\n' +
        keep.map(function (s, i) { return Object.keys(s).map(function (k) { return 'stream_' + i + '/' + k + ' = ' + s[k] + '\n'; }).join(''); }).join('')
    };
  }
  /* the same layout as entries for a .zip, for browsers that cannot write to a folder */
  function zipFiles(lay) {
    var out = lay.wavs.map(function (w) { return { name: lay.dir + '/' + w.name, data: w.data }; });
    if (lay.tres) out.push({ name: lay.dir + '/' + lay.tres, data: tres(lay.dir, lay.wavs.map(function (w) { return w.name; }), null).text });
    return out;
  }

  /* ---------- project folder ---------- */
  async function getFile(dir, name) {
    try { return await (await dir.getFileHandle(name)).getFile(); }
    catch (e) { if (e && e.name === 'NotFoundError') return null; throw e; }
  }
  async function put(dir, name, data) {
    var w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    try { await w.write(data); await w.close(); } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
  }
  /* Writes a layout under the chosen folder (under sfx/ if that folder is the project root). Files keep their names, so Godot
     reimports in place and scenes keep their references. Nothing is ever deleted: takes left from a bigger export are reported. */
  async function send(dir, lay) {
    var rootDir = !!(await getFile(dir, 'project.godot'));
    var top = rootDir ? await dir.getDirectoryHandle('sfx', { create: true }) : dir;
    var d = await top.getDirectoryHandle(lay.dir, { create: true });
    var updated = !!(await getFile(d, lay.wavs[0].name)), i, stale = 0, foreign = false;
    for (i = 0; i < lay.wavs.length; i++) await put(d, lay.wavs[i].name, lay.wavs[i].data);
    if (lay.tres) {
      var names = lay.wavs.map(function (w) { return w.name; }), old = await getFile(d, lay.tres), t = tres(lay.dir, names, old && await old.text());
      if (!t) foreign = true; else if (t.changed) await put(d, lay.tres, t.text);
      for (i = names.length + 1; await getFile(d, lay.dir + '_' + pad(i) + '.wav'); i++) stale++;
    }
    return { path: (rootDir ? 'sfx/' : '') + lay.dir + '/', updated: updated, stale: stale, foreign: foreign };
  }

  /* the chosen folder is remembered between visits */
  function db(fn) {
    return new Promise(function (ok, no) {
      var o = indexedDB.open('eefecks', 1);
      o.onupgradeneeded = function () { o.result.createObjectStore('kv'); };
      o.onerror = function () { no(o.error); };
      o.onsuccess = function () {
        var t = o.result.transaction('kv', 'readwrite'), r = fn(t.objectStore('kv'));
        t.oncomplete = function () { o.result.close(); ok(r.result); }; t.onerror = t.onabort = function () { o.result.close(); no(t.error); };
      };
    });
  }
  var api = {
    layout: layout, tres: tres, zipFiles: zipFiles, send: send,
    supported: function () { return typeof root.showDirectoryPicker === 'function'; },
    recall: function () { return db(function (s) { return s.get('godot'); }).catch(function () { return null; }); },
    pick: async function () {
      var d = await root.showDirectoryPicker({ id: 'eefecks-godot', mode: 'readwrite' });
      await db(function (s) { return s.put(d, 'godot'); }).catch(function () {}); return d;
    },
    allowed: async function (d) { var o = { mode: 'readwrite' }; return await d.queryPermission(o) === 'granted' || await d.requestPermission(o) === 'granted'; }
  };
  root.SFXGodot = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
