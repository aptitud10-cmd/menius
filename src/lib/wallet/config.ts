import 'server-only';

// Apple Wallet: certificado del Pass Type ID `pass.app.menius.order` (SCUART LLC).
// Los PEM van en base64 en las variables de entorno (Vercel); nunca en el repo.
// El certificado vence el 2028-01-08: renovarlo antes o los pases dejan de actualizarse.
export interface WalletConfig {
  passTypeId: string;
  teamId: string;
  signerCert: string;
  signerKey: string;
  wwdr: string;
  webServiceURL: string;
}

const b64 = (v: string | undefined) => (v ? Buffer.from(v, 'base64').toString('utf8') : '');

let cached: WalletConfig | null | undefined;

/** null si falta alguna variable: el botón no se muestra y no se manda nada. */
export function walletConfig(): WalletConfig | null {
  if (cached !== undefined) return cached;
  const signerCert = b64(process.env.WALLET_PASS_CERT_B64);
  const signerKey = b64(process.env.WALLET_PASS_KEY_B64);
  const wwdr = b64(process.env.WALLET_WWDR_CERT_B64);
  const passTypeId = process.env.WALLET_PASS_TYPE_ID || 'pass.app.menius.order';
  const teamId = process.env.APPLE_TEAM_ID || '';
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app').replace(/\/$/, '');
  cached = signerCert && signerKey && wwdr && teamId
    ? { passTypeId, teamId, signerCert, signerKey, wwdr, webServiceURL: `${appUrl}/api/wallet` }
    : null;
  return cached;
}
