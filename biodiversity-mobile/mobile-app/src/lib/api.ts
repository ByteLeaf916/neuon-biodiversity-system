import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';

export type User = { id: number; email: string; displayName: string; role: { key: string; name: string } };
export type Session = { accessToken: string; user: User };
export type Species = { id: number; plantCode: string; commonName: string; scientificName: string; family: string; conservationStatus: string; description: string; imageUrl: string | null };
export type PlantRecord = { id: number; clientUuid?: string; speciesId: number | null; botanistName: string; scientificNameGuess: string | null; latitude: number | string; longitude: number | string; locationZone: string; heightCm: number | null; morphologyNotes: string | null; photoUrl: string | null; photoUrls?: string[]; status: 'pending' | 'approved' | 'rejected'; observedAt: string; species?: Species | null };
export type TaggedPlant = { id: number; uuid: string; tagCode: string; status: 'active' | 'retired'; qrCodePayload: string; species: Species; observations: PlantRecord[] };
export type QueuedPhoto = { uri: string; mimeType: string | null };
export type RecordInput = { clientUuid: string; taggedPlantUuid?: string; speciesId?: number; scientificNameGuess?: string; latitude: number; longitude: number; locationZone: string; heightCm?: number; morphologyNotes?: string; photoUrl?: string; photoUrls?: string[]; localPhotos?: QueuedPhoto[] };
export type RecognitionResult = { detected: boolean; message: string; species?: string; confidence?: number; plantConfidence: number };

const SESSION_KEY = 'neuon.session';
const SPECIES_KEY = '@neuon/species';
const QUEUE_KEY = '@neuon/record-queue';
const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
const developmentHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL = configuredUrl || `http://${developmentHost || 'localhost'}:3000/api`;
export const apiOrigin = API_URL.replace(/\/api$/, '');

export class ApiError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}

export async function request<T>(path: string, accessToken?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init.headers,
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new ApiError(body.error?.message || 'Request failed', response.status);
  return body as T;
}

export async function uploadImage(uri: string, accessToken: string, declaredType?: string | null) {
  const detectedType = (declaredType || '').split(';', 1)[0].trim().toLowerCase();
  const normalizedType = detectedType === 'image/jpg' ? 'image/jpeg' : detectedType;
  const contentType = ['image/jpeg', 'image/png', 'image/webp'].includes(normalizedType)
    ? normalizedType
    : 'image/jpeg';
  const response = await FileSystem.uploadAsync(`${API_URL}/uploads/images`, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': contentType },
  });
  const body = response.body ? JSON.parse(response.body) : {};
  if (response.status < 200 || response.status >= 300) {
    throw new ApiError(body.error?.message || 'Image upload failed', response.status);
  }
  return body.data.photoUrl as string;
}

export async function recognizePlant(uri: string, accessToken: string, declaredType?: string | null) {
  const detectedType = (declaredType || '').split(';', 1)[0].trim().toLowerCase();
  const normalizedType = detectedType === 'image/jpg' ? 'image/jpeg' : detectedType;
  const contentType = ['image/jpeg', 'image/png', 'image/webp'].includes(normalizedType)
    ? normalizedType
    : 'image/jpeg';
  const response = await FileSystem.uploadAsync(`${API_URL}/recognition/predict`, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': contentType },
  });
  const body = response.body ? JSON.parse(response.body) : {};
  if (response.status < 200 || response.status >= 300) {
    throw new ApiError(body.error?.message || 'Plant recognition failed', response.status);
  }
  return body.data as RecognitionResult;
}

export const sessionStore = {
  load: async () => JSON.parse((await SecureStore.getItemAsync(SESSION_KEY)) || 'null') as Session | null,
  save: async (session: Session) => SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session)),
  clear: async () => SecureStore.deleteItemAsync(SESSION_KEY),
};

export async function loadSpecies(token: string): Promise<Species[]> {
  try {
    const { data } = await request<{ data: Species[] }>('/species', token);
    await AsyncStorage.setItem(SPECIES_KEY, JSON.stringify(data));
    return data;
  } catch (error) {
    const cached = await AsyncStorage.getItem(SPECIES_KEY);
    if (cached) return JSON.parse(cached) as Species[];
    throw error;
  }
}

const PENDING_UPLOAD_DIR = FileSystem.documentDirectory + 'pending-uploads/';

function queuedPhotoExtension(mimeType?: string | null) {
  const normalized = (mimeType || '').split(';', 1)[0].trim().toLowerCase();
  if (normalized === 'image/png') return 'png';
  if (normalized === 'image/webp') return 'webp';
  return 'jpg';
}

export async function persistQueuedPhotos(photos: QueuedPhoto[]) {
  if (!photos.length) return [];
  await FileSystem.makeDirectoryAsync(PENDING_UPLOAD_DIR, { intermediates: true });
  const persisted: QueuedPhoto[] = [];
  try {
    for (const photo of photos) {
      const uri = `${PENDING_UPLOAD_DIR}${createUuid()}.${queuedPhotoExtension(photo.mimeType)}`;
      await FileSystem.copyAsync({ from: photo.uri, to: uri });
      persisted.push({ uri, mimeType: photo.mimeType });
    }
    return persisted;
  } catch (error) {
    await Promise.all(persisted.map(photo => FileSystem.deleteAsync(photo.uri, { idempotent: true })));
    throw error;
  }
}

async function removeQueuedPhotos(photos: QueuedPhoto[]) {
  await Promise.all(photos.map(photo => FileSystem.deleteAsync(photo.uri, { idempotent: true })));
}

export async function queueRecord(input: RecordInput) {
  const queue = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) || '[]') as RecordInput[];
  if (!queue.some(item => item.clientUuid === input.clientUuid)) queue.push(input);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

export async function queuedRecordCount() {
  return (JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) || '[]') as RecordInput[]).length;
}

export async function syncQueuedRecords(token: string) {
  const queue = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) || '[]') as RecordInput[];
  const remaining: RecordInput[] = [];
  let synced = 0;
  for (const input of queue) {
    try {
      const { localPhotos = [], ...payload } = input;
      const uploadedUrls = localPhotos.length
        ? await Promise.all(localPhotos.map(photo => uploadImage(photo.uri, token, photo.mimeType)))
        : payload.photoUrls;
      await request('/plant-records', token, {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          ...(uploadedUrls?.length ? { photoUrl: uploadedUrls[0], photoUrls: uploadedUrls } : {}),
        }),
      });
      await removeQueuedPhotos(localPhotos);
      synced += 1;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await removeQueuedPhotos(input.localPhotos || []);
        synced += 1;
      } else remaining.push(input);
    }
  }
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return { synced, remaining: remaining.length };
}

export function createUuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
