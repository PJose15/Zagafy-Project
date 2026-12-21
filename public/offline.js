(() => {
  const el = id => document.getElementById(id);
  const field = el('draft');
  const empty = 'No offline copy on this device. Reconnect and prepare a chapter in Version history.';
  el('hint').textContent = empty;
  try {
    // The account gate chooses a workspace in this tab. Never guess the
    // browser's first author on a shared device or accept a scope from a URL.
    const scope = sessionStorage.getItem('zagafy_notebook_scope');
    if (scope === null && localStorage.getItem('zagafy_workspace_sync_owner')) return;
    const prefix = scope || '';
    if (scope !== null && !localStorage.getItem(prefix + 'zagafy_workspace_sync_owner')) return;
    const project = location.pathname === '/offline.html' && new URLSearchParams(location.search).get('book') ||
      localStorage.getItem(prefix + 'zagafy_active_project');
    const key = prefix + 'zagafy_notebook:' + project;
    let previous = localStorage.getItem(key);
    if (!previous) return;
    const page = JSON.parse(previous);
    if (typeof page.text !== 'string') return;
    const es = page.language === 'es';
    document.documentElement.lang = es ? 'es' : 'en';
    const light = JSON.parse(localStorage.getItem(prefix + 'zagafy_workspace') || '{}');
    const now = new Date().toTimeString().slice(0, 5);
    const from = light.sunrise || '07:00', to = light.sunset || '19:00';
    const day = from < to ? now >= from && now < to : now >= from || now < to;
    const night = light.light === 'night' || (light.light !== 'day' && !day);
    document.body.classList.toggle('night', night);
    el('back').textContent = es ? 'Volver al conectarme' : 'Return when online';
    el('title').textContent = page.title;
    el('label').textContent = es ? 'Cuaderno sin conexión' : 'Offline notebook';
    el('hint').textContent = es ? 'Copia en texto plano. Al volver, añádela como capítulo nuevo desde el historial.' :
      'A plain-text copy. Return to Version history when online to add it as a new chapter.';
    field.hidden = false;
    field.value = page.text;
    let dirty = false;
    const status = el('status');
    const saved = es ? 'Guardado en este dispositivo' : 'Saved on this device';
    status.textContent = saved;
    field.addEventListener('input', () => {
      dirty = true;
      try {
        if (localStorage.getItem(key) !== previous) throw new Error();
        const value = JSON.stringify({ ...page, text: field.value, at: Date.now() });
        localStorage.setItem(key, value);
        previous = value;
        dirty = false;
        status.textContent = saved;
      } catch {
        status.textContent = es ? 'No se guardó. Descarga el texto antes de salir.' : 'Couldn’t save. Download your text before leaving.';
      }
    });
    window.addEventListener('beforeunload', event => {
      if (dirty) { event.preventDefault(); event.returnValue = true; }
    });
    el('download').hidden = false;
    el('download').textContent = es ? 'Descargar texto' : 'Download text';
    el('download').onclick = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([field.value], { type: 'text/plain;charset=utf-8' }));
      link.download = 'Zagafy.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
  } catch { el('hint').textContent = empty; }
})();
