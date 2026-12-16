// Google Drive (scope drive.file: Beyond only sees files and folders it created itself).
import { admin } from '../admin.ts';
import { gfetch } from './client.ts';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink';
const FOLDER = 'application/vnd.google-apps.folder';

type DriveFile = { id: string; webViewLink?: string };

/** Folder id for a path like "Beyond/Receipts/2026-12", created once and remembered. */
export async function ensureFolder(token: string, userId: string, path: string): Promise<string> {
  const { data: known } = await admin.from('drive_folders').select('folder_id').eq('user_id', userId).eq('path', path).maybeSingle();
  if (known) {
    // Still there? (He may have deleted it in Drive.)
    try {
      const f = await gfetch<{ id: string; trashed?: boolean }>(token, `${FILES}/${known.folder_id}?fields=id,trashed`);
      if (!f.trashed) return known.folder_id;
    } catch { /* recreate below */ }
  }
  const parts = path.split('/');
  const parent = parts.length > 1 ? await ensureFolder(token, userId, parts.slice(0, -1).join('/')) : undefined;
  const created = await gfetch<DriveFile>(token, `${FILES}?fields=id`, {
    method: 'POST',
    body: JSON.stringify({ name: parts[parts.length - 1], mimeType: FOLDER, parents: parent ? [parent] : undefined }),
  });
  await admin.from('drive_folders').upsert({ user_id: userId, path, folder_id: created.id });
  return created.id;
}

/** Multipart upload. `convertTo` lets Drive turn HTML into a Google Doc. */
export async function uploadFile(
  token: string,
  f: { name: string; folderId: string; mime: string; bytes: Uint8Array; convertTo?: string },
): Promise<DriveFile> {
  const boundary = `beyond${crypto.randomUUID().replace(/-/g, '')}`;
  const meta = JSON.stringify({ name: f.name, parents: [f.folderId], ...(f.convertTo ? { mimeType: f.convertTo } : {}) });
  const enc = new TextEncoder();
  const head = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${f.mime}\r\n\r\n`,
  );
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + f.bytes.length + tail.length);
  body.set(head, 0);
  body.set(f.bytes, head.length);
  body.set(tail, head.length + f.bytes.length);
  return gfetch<DriveFile>(token, UPLOAD, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

export const GOOGLE_DOC = 'application/vnd.google-apps.document';

/** Deletes a file Beyond created. */
export async function deleteFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(`${FILES}/${fileId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok && res.status !== 404) throw new Error(`drive_delete_${res.status}`);
}
