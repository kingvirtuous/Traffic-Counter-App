/**
 * Traffic Count — ground-truth counter UI.
 * Requires counter-core.js loaded first (window.CounterCore).
 *
 * The user watches a clip, presses 1–4 to count a vehicle passing, and the
 * tool builds rows for ai/benchmarks/clips.csv so benchmark.py can measure
 * the AI's accuracy.
 */
(function () {
  'use strict';

  var core = window.CounterCore;
  if (!core) {
    alert('counter-core.js failed to load.');
    return;
  }

  var MANIFEST_KEY = 'trafficCount.groundTruthManifest.v1';
  var state = core.createCounter();
  var manifest = loadManifest();
  var objectUrl = null;

  var video = document.getElementById('video');
  var fileInput = document.getElementById('file');
  var clipInput = document.getElementById('clip');
  var fpsInput = document.getElementById('fps');
  var playBtn = document.getElementById('play');
  var timeLabel = document.getElementById('time');
  var totalLabel = document.getElementById('total');
  var historyLabel = document.getElementById('history');
  var manifestList = document.getElementById('manifest');
  var manifestCount = document.getElementById('manifest-count');
  var rowPreview = document.getElementById('row-preview');
  var speedButtons = Array.prototype.slice.call(
    document.querySelectorAll('[data-speed]')
  );

  // ---- persistence ----------------------------------------------------
  function loadManifest() {
    try {
      var raw = localStorage.getItem(MANIFEST_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function saveManifest() {
    try {
      localStorage.setItem(MANIFEST_KEY, JSON.stringify(manifest));
    } catch (error) {
      // localStorage may be unavailable (private mode); ignore.
    }
  }

  // ---- rendering ------------------------------------------------------
  function renderCounter() {
    core.CLASSES.forEach(function (category) {
      var el = document.getElementById('count-' + category);
      if (el) el.textContent = String(state[category]);
    });
    totalLabel.textContent = String(core.total(state));
    historyLabel.textContent = String(state.history.length);
    renderRowPreview();
  }

  function renderRowPreview() {
    try {
      rowPreview.value = core.toCsvRow(clipInput.value, state);
    } catch (error) {
      rowPreview.value = '';
    }
  }

  function renderManifest() {
    manifestList.innerHTML = '';
    manifestCount.textContent = String(manifest.length);

    if (!manifest.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No clips added yet. Count a clip, then press "Add clip to manifest".';
      manifestList.appendChild(empty);
      return;
    }

    manifest.forEach(function (entry, index) {
      var row = document.createElement('div');
      row.className = 'manifest-row';

      var info = document.createElement('div');
      info.className = 'manifest-info';
      var name = document.createElement('div');
      name.className = 'manifest-name';
      name.textContent = entry.clip;
      var counts = document.createElement('div');
      counts.className = 'manifest-counts';
      counts.textContent =
        core.total(entry) +
        ' total · ' +
        entry.car +
        ' car · ' +
        entry.motorcycle +
        ' moto · ' +
        entry.bus +
        ' bus · ' +
        entry.truck +
        ' truck';
      info.appendChild(name);
      info.appendChild(counts);

      var remove = document.createElement('button');
      remove.className = 'ghost small';
      remove.textContent = 'Remove';
      remove.addEventListener('click', function () {
        manifest.splice(index, 1);
        saveManifest();
        renderManifest();
      });

      row.appendChild(info);
      row.appendChild(remove);
      manifestList.appendChild(row);
    });
  }

  function flash(category) {
    var el = document.getElementById('card-' + category);
    if (!el) return;
    el.classList.remove('flash');
    // Force reflow so repeated presses re-trigger the animation.
    void el.offsetWidth;
    el.classList.add('flash');
  }

  // ---- actions --------------------------------------------------------
  function add(category) {
    core.addCount(state, category);
    flash(category);
    renderCounter();
  }

  function undo() {
    core.undo(state);
    renderCounter();
  }

  function resetCounts() {
    core.reset(state);
    renderCounter();
  }

  function guessFps() {
    // No reliable fps API for <video>. Keep the user-editable value.
    var parsed = parseFloat(fpsInput.value);
    return parsed > 0 && parsed <= 240 ? parsed : 30;
  }

  function step(direction) {
    if (!video.src) return;
    video.pause();
    var delta = direction / guessFps();
    var duration = isFinite(video.duration) ? video.duration : 0;
    var next = video.currentTime + delta;
    if (next < 0) next = 0;
    if (duration && next > duration) next = duration;
    video.currentTime = next;
  }

  function togglePlay() {
    if (!video.src) return;
    if (video.paused) {
      video.play();
    } else {
      video.pause();
    }
  }

  function setSpeed(speed) {
    video.playbackRate = speed;
    speedButtons.forEach(function (button) {
      button.classList.toggle(
        'active',
        parseFloat(button.dataset.speed) === speed
      );
    });
  }

  function currentEntry() {
    var clip = core.normalizeClip(clipInput.value);
    if (!clip) {
      alert('Enter the clip path first, e.g. samples/highway.mp4');
      return null;
    }
    return {
      clip: clip,
      car: state.car,
      motorcycle: state.motorcycle,
      bus: state.bus,
      truck: state.truck,
    };
  }

  function addToManifest() {
    var entry = currentEntry();
    if (!entry) return;
    var existing = manifest.findIndex(function (item) {
      return item.clip === entry.clip;
    });
    if (existing >= 0) {
      manifest[existing] = entry;
    } else {
      manifest.push(entry);
    }
    saveManifest();
    renderManifest();
  }

  function manifestCsv() {
    var lines = [core.csvHeader()];
    manifest.forEach(function (entry) {
      lines.push(core.toCsvRow(entry.clip, entry));
    });
    return lines.join('\n') + '\n';
  }

  function downloadManifest() {
    if (!manifest.length) {
      alert('Add at least one clip to the manifest first.');
      return;
    }
    var blob = new Blob([manifestCsv()], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'clips.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function copyCurrentRow() {
    var text = rowPreview.value;
    if (!text) {
      alert('Nothing to copy yet — count a vehicle first.');
      return;
    }
    copyText(text).then(function (ok) {
      if (ok) {
        var button = document.getElementById('copy-row');
        var original = button.textContent;
        button.textContent = 'Copied!';
        setTimeout(function () {
          button.textContent = original;
        }, 1200);
      } else {
        rowPreview.select();
        alert('Press Ctrl+C to copy the selected row.');
      }
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(text);
        }
      );
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      rowPreview.value = text;
      rowPreview.select();
      return document.execCommand('copy');
    } catch (error) {
      return false;
    }
  }

  // ---- events ---------------------------------------------------------
  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    if (!file) return;

    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    video.load();

    resetCounts();
    if (!clipInput.value.trim() || clipInput.dataset.auto !== 'false') {
      clipInput.value = 'samples/' + file.name;
      clipInput.dataset.auto = 'true';
    }
    renderCounter();
  });

  clipInput.addEventListener('input', function () {
    clipInput.dataset.auto = 'false';
    renderRowPreview();
  });

  video.addEventListener('loadedmetadata', function () {
    if (isFinite(video.duration)) {
      timeLabel.textContent = '0.0 / ' + video.duration.toFixed(1) + 's';
    }
    setSpeed(1);
  });

  video.addEventListener('timeupdate', function () {
    if (!isFinite(video.duration)) return;
    timeLabel.textContent =
      video.currentTime.toFixed(1) + ' / ' + video.duration.toFixed(1) + 's';
  });

  video.addEventListener('play', function () {
    playBtn.textContent = 'Pause';
  });

  video.addEventListener('pause', function () {
    playBtn.textContent = 'Play';
  });

  playBtn.addEventListener('click', togglePlay);
  document.getElementById('back').addEventListener('click', function () {
    step(-1);
  });
  document.getElementById('forward').addEventListener('click', function () {
    step(1);
  });
  document.getElementById('undo').addEventListener('click', undo);
  document.getElementById('reset').addEventListener('click', resetCounts);
  document.getElementById('add-manifest').addEventListener('click', addToManifest);
  document.getElementById('download-manifest').addEventListener('click', downloadManifest);
  document.getElementById('copy-row').addEventListener('click', copyCurrentRow);

  speedButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      setSpeed(parseFloat(button.dataset.speed));
    });
  });

  core.CLASSES.forEach(function (category) {
    var card = document.getElementById('card-' + category);
    if (!card) return;
    card.addEventListener('click', function () {
      add(category);
    });
  });

  document.addEventListener('keydown', function (event) {
    var tag = (event.target && event.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }
    switch (event.key) {
      case '1':
        add('car');
        break;
      case '2':
        add('motorcycle');
        break;
      case '3':
        add('bus');
        break;
      case '4':
        add('truck');
        break;
      case 'Backspace':
        event.preventDefault();
        undo();
        break;
      case ' ':
        event.preventDefault();
        togglePlay();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        step(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        step(1);
        break;
      default:
        break;
    }
  });

  // ---- init -----------------------------------------------------------
  setSpeed(1);
  renderCounter();
  renderManifest();
})();
