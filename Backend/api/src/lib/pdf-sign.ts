import { plainAddPlaceholder } from '@signpdf/placeholder-plain';
import { P12Signer } from '@signpdf/signer-p12';
import { SignPdf } from '@signpdf/signpdf';
import forge from 'node-forge';

/** T-6510: signing a finished PDF with a certificate file (PKCS#12, `.pfx` or `.p12`). Local only: nothing is sent anywhere. */
export interface CertificateDetails {
  name: string;
  issuer: string | null;
  validFrom: Date;
  validTo: Date;
}

export type CertificateProblem = 'unreadable' | 'no_key';

/** Whose certificate it is and until when it counts, or why it can't be used. A wrong password reads as `unreadable`. */
export function readCertificate(file: Buffer, password: string): CertificateDetails | CertificateProblem {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(file.toString('binary')), false, password);
  } catch {
    return 'unreadable';
  }
  const bags = (type: string) => p12.getBags({ bagType: type })[type] ?? [];
  const key = [...bags(forge.pki.oids.pkcs8ShroudedKeyBag!), ...bags(forge.pki.oids.keyBag!)].find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!key?.n) return 'no_key';
  const cert = bags(forge.pki.oids.certBag!)
    .map((b) => b.cert)
    .find((c) => c && (c.publicKey as forge.pki.rsa.PublicKey).n?.compareTo(key.n) === 0);
  if (!cert) return 'no_key';
  const field = (holder: forge.pki.Certificate['subject'], name: string): string | null => (holder.getField(name) as { value?: string } | null)?.value ?? null;
  return {
    name: field(cert.subject, 'CN') ?? field(cert.subject, 'O') ?? cert.serialNumber,
    issuer: field(cert.issuer, 'CN') ?? field(cert.issuer, 'O'),
    validFrom: cert.validity.notBefore,
    validTo: cert.validity.notAfter,
  };
}

/** Room for the signature with its certificates, in bytes. */
const SIGNATURE_LENGTH = 16_384;

export async function signPdf(pdf: Buffer, certificate: { file: Buffer; password: string; name: string }, signingTime = new Date()): Promise<Buffer> {
  const prepared = plainAddPlaceholder({ pdfBuffer: pdf, reason: '', contactInfo: '', location: '', name: certificate.name, signatureLength: SIGNATURE_LENGTH, signingTime });
  return new SignPdf().sign(prepared, new P12Signer(certificate.file, { passphrase: certificate.password }), signingTime);
}
