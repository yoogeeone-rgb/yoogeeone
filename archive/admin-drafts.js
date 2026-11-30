function openDrafts() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('yoogeeone-archive',1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function draftTransaction(mode, operation) {
  const database = await openDrafts();
  try {
    return await new Promise((resolve,reject) => {
      const transaction = database.transaction('drafts',mode);
      const request = operation(transaction.objectStore('drafts'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const readDraft = () => draftTransaction('readonly', store => store.get('archive'));
export const writeDraft = draft => draftTransaction('readwrite', store => store.put(draft,'archive'));
