export const Constants = {
  // WhatsApp integration
  WHATSAPP_WEB_JWT_SECRET: process.env.WHATSAPP_WEB_JWT_SECRET || 'default-jwt-secret',
  WHATSAPP_WEB_SESSION_TIMEOUT: parseInt(process.env.WHATSAPP_WEB_SESSION_TIMEOUT || '300000'),
  INVITATION_CODE_LENGTH: 6, // Length of invitation code
};