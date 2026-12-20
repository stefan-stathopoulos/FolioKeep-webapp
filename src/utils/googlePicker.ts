export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
}

interface PickerDoc {
  id?: string;
  name?: string;
  mimeType?: string;
}

interface PickerCallbackData {
  action?: string;
  docs?: PickerDoc[];
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GooglePickerBuilder {
  addView: (viewId: unknown) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setCallback: (cb: (data: PickerCallbackData) => void) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  build: () => GooglePickerInstance;
}

interface GooglePickerGlobal {
  Action: {
    PICKED: string;
    CANCEL: string;
  };
  ViewId: {
    DOCS: unknown;
  };
  PickerBuilder: new () => GooglePickerBuilder;
}

interface GapiGlobal {
  load: (
    api: string,
    options: {
      callback: () => void;
      onerror?: () => void;
      timeout?: number;
      ontimeout?: () => void;
    }
  ) => void;
}

declare global {
  interface Window {
    gapi?: GapiGlobal;
    google?: {
      picker?: GooglePickerGlobal;
    };
  }
}

let pickerLoadPromise: Promise<GooglePickerGlobal> | null = null;

function loadGooglePickerApi(): Promise<GooglePickerGlobal> {
  if (typeof window !== 'undefined' && window.google?.picker) {
    return Promise.resolve(window.google.picker);
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }

  pickerLoadPromise = new Promise<GooglePickerGlobal>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!window.gapi) {
        pickerLoadPromise = null;
        reject(new Error('Google API loader failed to initialize.'));
        return;
      }
      window.gapi.load('picker', {
        callback: () => {
          if (window.google?.picker) {
            resolve(window.google.picker);
          } else {
            pickerLoadPromise = null;
            reject(new Error('Google Picker failed to load.'));
          }
        },
        onerror: () => {
          pickerLoadPromise = null;
          reject(new Error('Could not load Google Picker. Please check your connection.'));
        },
        timeout: 15000,
        ontimeout: () => {
          pickerLoadPromise = null;
          reject(new Error('Loading Google Drive browser timed out. Please try again.'));
        },
      });
    };

    if (window.gapi) {
      loadPickerModule();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existing) {
      existing.addEventListener('load', loadPickerModule, { once: true });
      existing.addEventListener(
        'error',
        () => {
          pickerLoadPromise = null;
          reject(new Error('Could not load Google Drive browser script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error('Could not load Google Drive browser script.'));
    };
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}

export async function openGoogleDrivePicker(accessToken: string): Promise<PickedDriveFile | null> {
  const pickerApi = await loadGooglePickerApi();

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise<PickedDriveFile | null>((resolve) => {
    let settled = false;

    const picker = new pickerApi.PickerBuilder()
      .addView(pickerApi.ViewId.DOCS)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: PickerCallbackData) => {
        if (settled) return;
        if (data.action === pickerApi.Action.PICKED) {
          settled = true;
          const doc = data.docs?.[0];
          if (doc?.id) {
            resolve({
              id: doc.id,
              name: doc.name ?? 'Google Drive Document',
              mimeType: doc.mimeType ?? '',
            });
          } else {
            resolve(null);
          }
        } else if (data.action === pickerApi.Action.CANCEL) {
          settled = true;
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}
