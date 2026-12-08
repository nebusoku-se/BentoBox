// キャンバスの録画（フタが閉まるところを短い動画に）

const TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

export class CanvasRecorder {
  private rec: MediaRecorder | null = null;

  /** 録画を始める。止まったら onDone に動画（撮れなければ null）を渡す */
  start(canvas: HTMLCanvasElement, onDone: (video: Blob | null) => void): void {
    this.rec = null;
    if (!('MediaRecorder' in window) || !canvas.captureStream) return onDone(null);
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return onDone(null);
    try {
      const stream = canvas.captureStream(30);
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 });
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        onDone(chunks.length ? new Blob(chunks, { type: type.split(';')[0] }) : null);
      };
      rec.start();
      this.rec = rec;
    } catch {
      onDone(null);
    }
  }

  stop(): void {
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    this.rec = null;
  }
}
