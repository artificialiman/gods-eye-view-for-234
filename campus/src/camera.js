/** The camera layer: one photo, tied to a place, kept only if the student says so. */
const LONGEST = 1440;

export function createCamera({ $, status, keep }) {
  const video = $('lens-view'), still = $('still');
  let stream = null, photo = null, wanted = false;

  const stop = () => { wanted = false; stream?.getTracks().forEach((track) => track.stop()); stream = null; video.srcObject = null; };
  const stage = (name) => { $('camera').dataset.stage = name; };
  function clear() {
    if (still.src) URL.revokeObjectURL(still.src);
    still.removeAttribute('src');
    photo = null;
  }
  async function start() {
    clear();
    wanted = true;
    stage('wait');
    try {
      const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false });
      if (!wanted) { got.getTracks().forEach((track) => track.stop()); return; }
      stream?.getTracks().forEach((track) => track.stop());
      stream = got;
      video.srcObject = stream;
      await video.play();
      stage('live');
    } catch {
      if (wanted) stage('none');
    }
  }
  async function take(source, width, height) {
    const scale = Math.min(1, LONGEST / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
    clear();
    photo = blob;
    still.src = URL.createObjectURL(blob);
    stage('taken');
  }
  $('shutter').addEventListener('click', () => { if (video.videoWidth) take(video, video.videoWidth, video.videoHeight); });
  $('photo-file').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      await take(image, image.width, image.height);
    } catch { status('That file is not a photo this browser can open.'); }
  });
  $('retake').addEventListener('click', () => { clear(); if (stream) stage('live'); else start(); });
  $('keep').addEventListener('click', async () => {
    if (!photo) return;
    const blob = photo;
    photo = null; // a second tap must not keep it twice
    try { await keep(blob); clear(); } catch { photo = blob; status('Not kept: this browser has no storage left, or blocks it.'); }
  });
  return { start, stop() { stop(); clear(); } };
}
