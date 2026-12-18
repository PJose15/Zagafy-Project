// Twitter card image — reuses the OpenGraph image composition.
// Next.js convention picks this up automatically for `twitter:image`.
export const runtime = 'edge';
export { alt, size, contentType, default } from './opengraph-image';
