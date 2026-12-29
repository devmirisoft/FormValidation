/** A signatory's uploaded signature. `src` is a signed, data or object URL made after the access check. */
export function SignatureImage({ src, name }: { src: string; name: string | null }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- expiring or in-memory URL; nothing for next/image to optimise
    <img src={src} alt={name ? `Signature of ${name}` : "Uploaded signature"} className="h-14 max-w-48 object-contain object-left" />
  );
}
