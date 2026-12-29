// Preserve original filenames for downloads. Numbers are local to the visible list.
export function clinicDocumentLabels(files: readonly string[]) {
  const totals = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const file of files) totals.set(file, (totals.get(file) ?? 0) + 1);
  return files.map(file => {
    const count = totals.get(file);
    if (!count || count === 1) return file;
    const index = (seen.get(file) ?? 0) + 1;
    seen.set(file, index);
    return file + " (" + index + "/" + count + ")";
  });
}
