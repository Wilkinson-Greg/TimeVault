export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(seconds).padStart(2, "0"),
  ].join(":");
}

export function formatDurationHuman(totalSeconds: number): string {
  if (totalSeconds <= 0) {
    return "0 seconds";
  }

  if (totalSeconds % 3600 === 0) {
    const hours = totalSeconds / 3600;
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }

  if (totalSeconds % 60 === 0) {
    const minutes = totalSeconds / 60;
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }

  if (totalSeconds > 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return minutes > 0
      ? `${hours}h ${minutes}m`
      : `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }

  return `${totalSeconds} ${totalSeconds === 1 ? "second" : "seconds"}`;
}

export function formatDurationAdjective(totalSeconds: number): string {
  if (totalSeconds <= 0) {
    return "0-second";
  }

  if (totalSeconds % 3600 === 0) {
    return `${totalSeconds / 3600}-hour`;
  }

  if (totalSeconds % 60 === 0) {
    return `${totalSeconds / 60}-minute`;
  }

  if (totalSeconds > 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}-hour`;
  }

  return `${totalSeconds}-second`;
}
