// Lämnar ut en fil: delningsrutan i telefonen, vanlig nedladdning på PC och när delning inte går.
const isPhone = () => matchMedia('(pointer: coarse)').matches;

export async function giveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (isPhone() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'downloaded';
}

export function pickFile() {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    input.id = 'kopia-fil';
    input.onchange = () => { ok(input.files[0] ?? null); input.remove(); };
    input.oncancel = () => { ok(null); input.remove(); };
    document.getElementById('kopia-fil')?.remove();
    document.body.append(input);
    input.click();
  });
}
