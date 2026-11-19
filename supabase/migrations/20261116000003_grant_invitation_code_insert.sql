GRANT INSERT (
  code,
  sender_phone,
  recipient_phone,
  recipient_name,
  expires_at,
  used,
  created_by
) ON public.invitation_codes TO authenticated;
