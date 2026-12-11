const { z } = require('zod');

const ALLOWED_YEARS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  '5th Year',
  '6th Year',
];

const ALLOWED_REGISTRATION_TYPES = ['Individual', 'Team'];

const ALLOWED_EVENTS = [
  'Coding',
  'Gaming',
  'Painting',
  'Photo & Video Editing',
  'Drama / Acting',
  'Technical Quiz',
  'Sport',
  'Dance',
  'Others',
];

const phoneRegex = /^[+]?[0-9\s()-]{7,20}$/;

const registrationInputSchema = z.object({
  firstName: z.string().trim().min(1, 'Full Name is required').max(120),
  lastName: z.string().trim().min(1, 'Last Name is required').max(120),
  addressLocation: z.string().trim().min(2, 'Address / Location is required').max(400),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(255),
  mobileNumber: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please enter a valid mobile number (7-20 digits)'),
  whatsappNumber: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please enter a valid WhatsApp number (7-20 digits)'),
  collegeName: z.string().trim().min(2, 'University & College Name is required').max(255),
  department: z.string().trim().min(1, 'Department is required').max(160),
  yearOfStudy: z.enum(ALLOWED_YEARS, {
    errorMap: () => ({ message: 'Please select a valid Current Year of Study' }),
  }),
  course: z.string().trim().min(1, 'Course is required').max(160),
  rollNumber: z.string().trim().min(1, 'Student Roll Number is required').max(80),
  registrationType: z.enum(ALLOWED_REGISTRATION_TYPES, {
    errorMap: () => ({ message: 'Please select Individual or Team registration type' }),
  }),
  teamName: z.string().trim().max(160).optional().nullable(),
  events: z
    .array(z.enum(ALLOWED_EVENTS))
    .min(1, 'Please select at least one event to participate in'),
  otherEventNote: z.string().trim().max(255).optional().nullable(),
});

const adminUpdateRegistrationSchema = registrationInputSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided to update' }
);

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required').max(255),
  password: z.string().min(4, 'Password is required').max(200),
  role: z.enum(['admin', 'scanner']).optional(),
});

const rejectSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
  sendEmail: z.boolean().optional().default(false),
});

const scanSchema = z.object({
  qrToken: z.string().trim().min(10, 'Invalid QR code payload').max(500),
  deviceInfo: z.string().trim().max(300).optional().default(''),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

const createScannerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, ., _, -'),
  email: z.string().trim().toLowerCase().email().max(255),
  fullName: z.string().trim().min(2).max(160),
  counterName: z.string().trim().min(2).max(120).default('Main Food Counter'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});

const updateScannerSchema = z.object({
  fullName: z.string().trim().min(2).max(160).optional(),
  counterName: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(200).optional(),
});

function formatZodError(err) {
  return err.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

module.exports = {
  ALLOWED_YEARS,
  ALLOWED_REGISTRATION_TYPES,
  ALLOWED_EVENTS,
  registrationInputSchema,
  adminUpdateRegistrationSchema,
  loginSchema,
  rejectSchema,
  scanSchema,
  createScannerSchema,
  updateScannerSchema,
  formatZodError,
};
