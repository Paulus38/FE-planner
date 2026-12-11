export interface BookAnnotation {
  id: string;
  bookId: string;
  page: number;
  type: 'quote' | 'summary';
  text: string;
  createdAt: string;
}

const DATABASE_NAME = 'study-planner-book-library';
const DATABASE_VERSION = 1;
const FILES_STORE = 'files';
const NOTES_STORE = 'notes';

export async function validateBookPdf(file: File): Promise<void> {
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Vui lòng chọn tệp PDF.');
  }
  if (await file.slice(0, 5).text() !== '%PDF-') {
    throw new Error('Tệp được chọn không phải PDF hợp lệ.');
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt này không hỗ trợ lưu trữ sách.'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      database.createObjectStore(FILES_STORE, { keyPath: 'bookId' });
      const notes = database.createObjectStore(NOTES_STORE, { keyPath: 'id' });
      notes.createIndex('bookId', 'bookId', { unique: false });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Không thể mở thư viện sách.'));
  });
}

async function runTransaction<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    let result: T;
    let settled = false;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => {
      settled = true;
      database.close();
      reject(request.error || new Error('Không thể lưu dữ liệu sách.'));
    };
    transaction.onabort = () => {
      if (settled) return;
      settled = true;
      database.close();
      reject(transaction.error || new Error('Không thể lưu dữ liệu sách.'));
    };
    transaction.onerror = () => {
      if (settled) return;
      settled = true;
      database.close();
      reject(transaction.error || new Error('Không thể lưu dữ liệu sách.'));
    };
    transaction.oncomplete = () => {
      database.close();
      if (!settled) resolve(result);
    };
  });
}

export async function saveBookPdf(bookId: string, file: File): Promise<void> {
  await runTransaction(FILES_STORE, 'readwrite', (store) =>
    store.put({ bookId, name: file.name, blob: file }),
  );
}

export async function getBookPdf(bookId: string): Promise<{ name: string; blob: Blob } | undefined> {
  return runTransaction(FILES_STORE, 'readonly', (store) => store.get(bookId));
}

export async function getBookAnnotations(bookId: string): Promise<BookAnnotation[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(NOTES_STORE, 'readonly');
    const request = transaction.objectStore(NOTES_STORE).index('bookId').getAll(bookId);
    request.onsuccess = () => {
      resolve((request.result as BookAnnotation[]).sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)));
    };
    request.onerror = () => reject(request.error || new Error('Không thể tải ghi chú.'));
    transaction.oncomplete = () => database.close();
  });
}

export async function saveBookAnnotation(annotation: BookAnnotation): Promise<void> {
  await runTransaction(NOTES_STORE, 'readwrite', (store) => store.put(annotation));
}

export async function deleteBookAnnotation(annotationId: string): Promise<void> {
  await runTransaction(NOTES_STORE, 'readwrite', (store) => store.delete(annotationId));
}

export async function deleteBookLibraryData(bookId: string): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([FILES_STORE, NOTES_STORE], 'readwrite');
    transaction.objectStore(FILES_STORE).delete(bookId);
    const notes = transaction.objectStore(NOTES_STORE);
    const request = notes.index('bookId').openKeyCursor(bookId);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        notes.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error || new Error('Không thể xóa dữ liệu sách.'));
    transaction.onabort = () => reject(transaction.error || new Error('Không thể xóa dữ liệu sách.'));
  });
}
