/** Own one scanner camera request/stream, including requests still awaiting permission. */
export class CameraSession {
  private revision = 0;
  private stream: MediaStream | null = null;

  get activeStream(): MediaStream | null {
    return this.stream;
  }

  async start(getStream: () => Promise<MediaStream>): Promise<MediaStream | null> {
    this.stop();
    const revision = this.revision;
    let stream: MediaStream;
    try {
      stream = await getStream();
    } catch (error) {
      if (this.revision !== revision) return null;
      throw error;
    }
    if (this.revision !== revision) {
      for (const track of stream.getTracks()) track.stop();
      return null;
    }
    this.stream = stream;
    return stream;
  }

  stop(): void {
    this.revision++;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
  }
}
