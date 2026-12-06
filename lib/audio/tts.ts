import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

// From Vercel's datacenter IPs Edge TTS can take 15s+ to answer, so a short cap
// kills requests that would have succeeded. One generous attempt per job run
// fits inside the worker's maxDuration; the job queue handles retries.
const ATTEMPT_TIMEOUT_MS = 45_000;

export function synthesize(text: string, voice: string): Promise<Buffer> {
  return synthesizeOnce(text, voice);
}

async function synthesizeOnce(text: string, voice: string): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioStream } = tts.toStream(text);
        const buffers: Buffer[] = [];
        let bytes = 0;
        for await (const chunk of audioStream) {
          const buffer = Buffer.from(chunk);
          bytes += buffer.length;
          if (bytes > 5_000_000) throw new Error("TTS response exceeded the chunk limit");
          buffers.push(buffer);
        }
        return Buffer.concat(buffers);
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { tts.close(); reject(new Error("Audio generation timed out")); }, ATTEMPT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    tts.close();
  }
}
