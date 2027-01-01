import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const alt = 'MIVESSORA — Organic Skincare & Beauty Store Pakistan';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

const logoPromise = readFile(join(process.cwd(), 'public', 'images', 'logo.png'))
  .then((buffer) => Uint8Array.from(buffer).buffer)
  .catch(() => null);

export default async function OpenGraphImage() {
  const logoBuffer = await logoPromise;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #F8FCFF 0%, #E4F5FB 55%, #D9F8FC 100%)',
          color: '#163B66',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {logoBuffer ? (
            // eslint-disable-next-line @next/next/no-img-element -- Satori ImageResponse supports ArrayBuffer img src at runtime
            <img
              // @ts-expect-error Satori accepts ArrayBuffer in <img src>
              src={logoBuffer}
              alt="MIVESSORA"
              height={68}
              style={{ objectFit: 'contain' }}
            />
          ) : (
            <div
              style={{
                fontSize: 40,
                fontWeight: 800,
                letterSpacing: '0.18em',
                color: '#163B66',
              }}
            >
              MIVESSORA
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 20px',
              borderRadius: 999,
              backgroundColor: '#C6D8E6',
              color: '#163B66',
              fontSize: 18,
              fontWeight: 600,
              letterSpacing: '0.08em',
            }}
          >
            PAKISTAN • PKR
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            maxWidth: 920,
          }}
        >
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.1,
              color: '#163B66',
            }}
          >
            Organic Skincare &amp; Beauty Store
          </div>
          <div
            style={{
              fontSize: 28,
              fontWeight: 500,
              lineHeight: 1.4,
              color: '#395C78',
            }}
          >
            Browse skincare essentials, view verified product details, and shop in Pakistani Rupees.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid #C9DCE5',
            paddingTop: 24,
            fontSize: 22,
            color: '#163B66',
            fontWeight: 600,
          }}
        >
          <span>MIVESSORA</span>
          <span style={{ color: '#395C78', fontWeight: 500 }}>
            Skincare • Beauty Bundles • Nationwide Delivery
          </span>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
