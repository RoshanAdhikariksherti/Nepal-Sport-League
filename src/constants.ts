export const Constants = {
  // WhatsApp OTP/JWT secrets live on the SERVER (Supabase edge functions read
  // them via Deno.env.get). Never ship signing secrets in the client bundle.
  INVITATION_CODE_LENGTH: 6, // Length of invitation code
};
