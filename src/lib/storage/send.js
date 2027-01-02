/** In the browser: sends a file to wherever files go now, and gives back its address. */
export async function sendFile(file, purpose) {
  const say = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? (r.status === 413 ? 'The file is too big.' : 'The file was not saved. Try again.')); return j; };
  const { direct, most } = await say(await fetch(`/api/files/ticket?for=${purpose}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: file.type, size: file.size, name: file.name }) }));
  if (direct) {
    const form = new FormData(); for (const [k, v] of Object.entries(direct.fields)) form.append(k, v); form.append('file', file);
    const r = await fetch(direct.url, { method: 'POST', body: form }).catch(() => null); const j = await r?.json().catch(() => null); if (r?.ok && j?.secure_url) return { url: j.secure_url };
    if (file.size > most) throw new Error('Cloudinary did not take this file. Jeton’s own storage takes at most 4 MB.');
  } else if (file.size > most) throw new Error('The file is too big. At most 4 MB. A superadmin can set up Cloudinary under Settings, File Storage.');
  return say(await fetch(`/api/files?for=${purpose}`, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name ?? '') }, body: file }));
}
