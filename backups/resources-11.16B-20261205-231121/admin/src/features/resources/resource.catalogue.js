export const resourceCatalogue = Object.freeze(
[
    {
        "actor":  "admin",
        "key":  "services",
        "label":  "Construction services",
        "path":  "/construction-services",
        "module":  "services",
        "permission":  "services",
        "fields":  [
                       "name",
                       "title",
                       "slug",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/services",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "projects",
        "label":  "Projects",
        "path":  "/projects",
        "module":  "projects",
        "permission":  "projects",
        "fields":  [
                       "reference",
                       "name",
                       "progressPercent",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/projects",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "clients",
        "label":  "Customers",
        "path":  "/customers",
        "module":  "clients",
        "permission":  "clients",
        "fields":  [
                       "firstName",
                       "lastName",
                       "email",
                       "clientType",
                       "companyName",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/clients",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "leads",
        "label":  "Leads",
        "path":  "/leads",
        "module":  "leads",
        "permission":  "leads",
        "fields":  [
                       "reference",
                       "name",
                       "firstName",
                       "lastName",
                       "email",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/leads",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "enquiries",
        "label":  "Enquiries",
        "path":  "/enquiries",
        "module":  "enquiries",
        "permission":  "enquiries",
        "fields":  [
                       "reference",
                       "subject",
                       "priority",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/enquiries",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "appointments",
        "label":  "Appointments",
        "path":  "/appointments",
        "module":  "appointments",
        "permission":  "appointments",
        "fields":  [
                       "reference",
                       "startsAt",
                       "meetingMode",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/appointments",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "quotations",
        "label":  "Quotations",
        "path":  "/quotations",
        "module":  "quotations",
        "permission":  "quotations",
        "fields":  [
                       "reference",
                       "title",
                       "currency",
                       "totalAmount",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/quotations",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "invoices",
        "label":  "Invoices",
        "path":  "/invoices",
        "module":  "invoices",
        "permission":  "invoices",
        "fields":  [
                       "reference",
                       "invoiceNumber",
                       "currency",
                       "totalAmount",
                       "paidAmount",
                       "outstandingAmount",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/invoices",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "payments",
        "label":  "Payments",
        "path":  "/payments",
        "module":  "payments",
        "permission":  "payments",
        "fields":  [
                       "reference",
                       "paymentReference",
                       "currency",
                       "amount",
                       "method",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/payments",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "documents",
        "label":  "Documents",
        "path":  "/documents",
        "module":  "documents",
        "permission":  "documents",
        "fields":  [
                       "title",
                       "documentType",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/documents",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "media",
        "label":  "Media library",
        "path":  "/media",
        "module":  "media",
        "permission":  "media",
        "fields":  [
                       "originalName",
                       "fileName",
                       "mimeType",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/media",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "administrators",
        "label":  "Administrators",
        "path":  "/administrators",
        "module":  "administrators",
        "permission":  "administrators",
        "fields":  [
                       "firstName",
                       "lastName",
                       "email",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/administrators",
        "personal":  false
    },
    {
        "actor":  "admin",
        "key":  "notification-inbox",
        "label":  "My notification inbox",
        "path":  "/notification-inbox",
        "module":  "notifications",
        "permission":  "",
        "fields":  [
                       "title",
                       "message",
                       "status",
                       "createdAt",
                       "readAt"
                   ],
        "kind":  "list",
        "endpoint":  "/admin/notifications",
        "personal":  true
    }
]
.map(item => Object.freeze({
    ...item,
    fields: Object.freeze([...item.fields]),
})));
