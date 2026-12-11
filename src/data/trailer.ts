export interface Trailer {
  src: string;
  captions: { src: string; language: string; label: string };
  transcript: string;
}

function mediaDestination(value: string): string {
  const input = value.trim();
  if (!input || /[\s\\]/.test(input)) throw new Error("Trailer assets need a valid local path or HTTPS URL.");
  const local = input.startsWith("/") && !input.startsWith("//");
  const url = new URL(input, local ? "https://studio.invalid" : undefined);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("Trailer assets must use local paths or credential-free HTTPS URLs.");
  }
  return local ? `${url.pathname}${url.search}` : url.href;
}

export function approvedTrailer(value: Trailer | null): Trailer | null {
  if (!value) return null;
  if (!value.transcript.trim() || !value.captions?.label.trim() || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(value.captions.language)) {
    throw new Error("A trailer needs an approved descriptive transcript and labelled caption track.");
  }
  return {
    src: mediaDestination(value.src),
    captions: { ...value.captions, src: mediaDestination(value.captions.src) },
    transcript: value.transcript.trim(),
  };
}
