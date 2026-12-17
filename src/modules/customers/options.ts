// Pure lists and labels for the customer master (safe in client components).
import type {
  ChangeStatus,
  CustomerDocumentType,
  CustomerStatus,
  CustomerType,
  Designation,
  PaymentTerms,
} from "@/src/generated/prisma/enums";

export const CUSTOMER_TYPES = ["DOMESTIC", "INTERNATIONAL"] as const satisfies readonly CustomerType[];
export const PAYMENT_TERMS = ["CREDIT", "ADVANCE"] as const satisfies readonly PaymentTerms[];
export const DESIGNATIONS = [
  "PRODUCTION_HEAD",
  "DIRECTOR",
  "PLANT_HEAD",
  "QC",
  "PURCHASE",
  "FINANCE",
  "OTHER",
] as const satisfies readonly Designation[];
export const DOCUMENT_TYPES = ["NDA", "OTHER"] as const satisfies readonly CustomerDocumentType[];

export const TYPE_LABELS: Record<CustomerType, string> = { DOMESTIC: "Domestic", INTERNATIONAL: "International" };
export const TERMS_LABELS: Record<PaymentTerms, string> = { CREDIT: "Credit", ADVANCE: "Advance" };
export const STATUS_LABELS: Record<CustomerStatus, string> = { ACTIVE: "Active", INACTIVE: "Inactive" };
export const CHANGE_STATUS_LABELS: Record<ChangeStatus, string> = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected" };
export const DOCUMENT_TYPE_LABELS: Record<CustomerDocumentType, string> = { NDA: "NDA", OTHER: "Other" };
export const DESIGNATION_LABELS: Record<Designation, string> = {
  PRODUCTION_HEAD: "Production head",
  DIRECTOR: "Director",
  PLANT_HEAD: "Plant head",
  QC: "QC",
  PURCHASE: "Purchase",
  FINANCE: "Finance",
  OTHER: "Other",
};

/** Indian states and union territories with their GST state codes (first two GSTIN digits). */
export const INDIAN_STATES: readonly { name: string; gst: string }[] = [
  { name: "Andaman and Nicobar Islands", gst: "35" },
  { name: "Andhra Pradesh", gst: "37" },
  { name: "Arunachal Pradesh", gst: "12" },
  { name: "Assam", gst: "18" },
  { name: "Bihar", gst: "10" },
  { name: "Chandigarh", gst: "04" },
  { name: "Chhattisgarh", gst: "22" },
  { name: "Dadra and Nagar Haveli and Daman and Diu", gst: "26" },
  { name: "Delhi", gst: "07" },
  { name: "Goa", gst: "30" },
  { name: "Gujarat", gst: "24" },
  { name: "Haryana", gst: "06" },
  { name: "Himachal Pradesh", gst: "02" },
  { name: "Jammu and Kashmir", gst: "01" },
  { name: "Jharkhand", gst: "20" },
  { name: "Karnataka", gst: "29" },
  { name: "Kerala", gst: "32" },
  { name: "Ladakh", gst: "38" },
  { name: "Lakshadweep", gst: "31" },
  { name: "Madhya Pradesh", gst: "23" },
  { name: "Maharashtra", gst: "27" },
  { name: "Manipur", gst: "14" },
  { name: "Meghalaya", gst: "17" },
  { name: "Mizoram", gst: "15" },
  { name: "Nagaland", gst: "13" },
  { name: "Odisha", gst: "21" },
  { name: "Puducherry", gst: "34" },
  { name: "Punjab", gst: "03" },
  { name: "Rajasthan", gst: "08" },
  { name: "Sikkim", gst: "11" },
  { name: "Tamil Nadu", gst: "33" },
  { name: "Telangana", gst: "36" },
  { name: "Tripura", gst: "16" },
  { name: "Uttar Pradesh", gst: "09" },
  { name: "Uttarakhand", gst: "05" },
  { name: "West Bengal", gst: "19" },
];

export const gstCodeFor = (state: string) => INDIAN_STATES.find((s) => s.name === state)?.gst ?? null;

/** Countries for international customers (India excluded: Indian customers are domestic). */
export const COUNTRIES: readonly string[] = [
  "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia",
  "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium",
  "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria",
  "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada", "Cape Verde", "Central African Republic", "Chad",
  "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica", "Côte d'Ivoire", "Croatia", "Cuba", "Cyprus",
  "Czechia", "Democratic Republic of the Congo", "Denmark", "Djibouti", "Dominica", "Dominican Republic",
  "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji",
  "Finland", "France", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala",
  "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras", "Hong Kong", "Hungary", "Iceland", "Indonesia",
  "Iran", "Iraq", "Ireland", "Israel", "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati",
  "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein",
  "Lithuania", "Luxembourg", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands",
  "Mauritania", "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco",
  "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger",
  "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan", "Palau", "Palestine", "Panama",
  "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar", "Romania", "Russia",
  "Rwanda", "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino",
  "São Tomé and Príncipe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore",
  "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain",
  "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania",
  "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan",
  "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay",
  "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe",
];

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
/** Full rupees for tables and detail views: ₹25,35,000 (paise only when present). */
export const formatINR = (value: string | number) => inr.format(Number(value)).replace(/\.00$/, "");

/** Human labels for fields shown in diffs (activity, approvals). */
export const FIELD_LABELS: Record<string, string> = {
  customerCode: "Customer code",
  name: "Name",
  type: "Type",
  gstin: "GSTIN",
  pan: "PAN",
  addressLine1: "Address line 1",
  addressLine2: "Address line 2",
  city: "City",
  state: "State",
  country: "Country",
  postalCode: "Postal code",
  paymentTerms: "Payment terms",
  creditLimit: "Credit limit",
  creditDays: "Credit period",
  remarks: "Remarks",
  assignedStaffId: "Assigned to",
  designation: "Designation",
  designationOther: "Designation (other)",
  phone: "Phone",
  email: "Email",
  isDecisionMaker: "Decision maker",
};

/** A stored diff value as people read it (enum labels, rupees, names instead of ids). */
export function displayValue(field: string, value: string | null, staffNames: Record<string, string> = {}): string {
  if (value == null || value === "") return "—";
  switch (field) {
    case "type":
      return TYPE_LABELS[value as CustomerType] ?? value;
    case "paymentTerms":
      return TERMS_LABELS[value as PaymentTerms] ?? value;
    case "designation":
      return DESIGNATION_LABELS[value as Designation] ?? value;
    case "creditLimit":
      return formatINR(value);
    case "creditDays":
      return `${value} days`;
    case "isDecisionMaker":
      return value === "true" ? "Yes" : "No";
    case "assignedStaffId":
      return staffNames[value] ?? "Another staff member";
    default:
      return value;
  }
}
