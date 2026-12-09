import { NextResponse } from 'next/server';

export const ACTION_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'X-Action-Version': '2.1.3',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: '/api/actions/quote/*',
          apiPath: '/api/actions/quote/*',
        },
        {
          pathPattern: '/actions/*',
          apiPath: '/api/actions/quote/*',
        },
      ],
    },
    { headers: ACTION_CORS_HEADERS }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_CORS_HEADERS });
}
