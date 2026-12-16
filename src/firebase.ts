import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const OWNER_EMAIL = 'sabirismayil01@gmail.com';
export const STOREFRONT_OWNER_EMAIL = 'elman.axundov.2021@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth: Auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function createGoogleAuthProvider(loginHintEmail?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters(
    loginHintEmail
      ? { prompt: 'select_account', login_hint: loginHintEmail }
      : { prompt: 'select_account' }
  );
  return provider;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface GoogleSignInErrorDetails {
  code: string;
  message: string;
  isCancelled: boolean;
  isPopupBlocked: boolean;
  suggestNewTab: boolean;
}

export function formatGoogleSignInError(err: unknown): GoogleSignInErrorDetails {
  const rawCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const codeMatch = rawCode || /auth\/[a-z0-9-]+/i.exec(rawMsg)?.[0] || '';
  const code = codeMatch.toLowerCase();
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  const isEmbeddedFrame = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (code === 'auth/popup-closed-by-user') {
    return {
      code,
      message: isEmbeddedFrame
        ? 'Google giriş pəncərəsi bağlandı. Daxili önizləmə çərçivəsində pəncərə avtomatik bağlanırsa, saytı yeni brauzer pəncərəsində açıb daxil olun.'
        : 'Giriş pəncərəsi bağlandı. Gmail hesabını seçmək üçün yenidən cəhd edin.',
      isCancelled: true,
      isPopupBlocked: false,
      suggestNewTab: isEmbeddedFrame,
    };
  }

  if (code === 'auth/cancelled-popup-request') {
    return {
      code,
      message: 'Əvvəlki giriş pəncərəsi ləğv edildi. Düyməni bir dəfə klikləyin.',
      isCancelled: true,
      isPopupBlocked: false,
      suggestNewTab: false,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      message:
        'Brauzer Google giriş pəncərəsini (pop-up) blokladı. Açılan pəncərələrə icazə verin və ya saytı yeni brauzer pəncərəsində açın.',
      isCancelled: false,
      isPopupBlocked: true,
      suggestNewTab: true,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      message: host
        ? `Bu domen (${host}) Firebase təhlükəsizlik siyahısında (Authorized domains) təsdiqlənməyib. Firebase Console-dan əlavə edin.`
        : 'Bu domen Firebase təhlükəsizlik siyahısında (Authorized domains) təsdiqlənməyib.',
      isCancelled: false,
      isPopupBlocked: false,
      suggestNewTab: false,
    };
  }

  if (
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported'
  ) {
    return {
      code,
      message:
        'Bu pəncərədə/brauzerdə cookie və ya pop-up məhdudlaşdırılıb. Saytı yeni brauzer pəncərəsində açıb Google ilə giriş edin.',
      isCancelled: false,
      isPopupBlocked: true,
      suggestNewTab: true,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      message:
        'Firebase Authentication ayarlarında Google ilə giriş provayderi aktiv deyil (auth/operation-not-allowed).',
      isCancelled: false,
      isPopupBlocked: false,
      suggestNewTab: false,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      message:
        'İnternet və ya Google serverləri ilə əlaqə yaradıla bilmədi. Şəbəkəni yoxlayıb yenidən cəhd edin.',
      isCancelled: false,
      isPopupBlocked: false,
      suggestNewTab: false,
    };
  }

  if (code === 'auth/user-disabled') {
    return {
      code,
      message: 'Bu Google hesabı sistemdə deaktiv edilib.',
      isCancelled: false,
      isPopupBlocked: false,
      suggestNewTab: false,
    };
  }

  if (code === 'auth/account-exists-with-different-credential') {
    return {
      code,
      message: 'Bu e-poçt ünvanı artıq başqa giriş üsulu ilə qeydiyyatdan keçib.',
      isCancelled: false,
      isPopupBlocked: false,
      suggestNewTab: false,
    };
  }

  if (code === 'auth/internal-error') {
    return {
      code,
      message:
        'Google giriş pəncərəsi açıla bilmədi (auth/internal-error). Saytı yeni brauzer pəncərəsində açıb yenidən cəhd edin.',
      isCancelled: false,
      isPopupBlocked: false,
      suggestNewTab: true,
    };
  }

  return {
    code,
    message: `Google ilə giriş zamanı xəta baş verdi${code ? ` (${code})` : ''}. Yenidən cəhd edin.`,
    isCancelled: false,
    isPopupBlocked: false,
    suggestNewTab: true,
  };
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'storefront_meta', 'main'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
