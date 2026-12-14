import { NextResponse } from "next/server";

// Endpoint demo switch-role dinonaktifkan demi keamanan isolasi akun & peran.
export async function POST() {
  return NextResponse.json(
    {
      error:
        "Endpoint switch-role sudah dinonaktifkan. Silakan login menggunakan akun sesuai peran masing-masing.",
    },
    { status: 410 }
  );
}
