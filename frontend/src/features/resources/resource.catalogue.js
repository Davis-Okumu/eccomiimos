export const resourceCatalogue = Object.freeze(
[
    {
        "actor":  "client",
        "key":  "profile",
        "label":  "My profile",
        "path":  "/account/profile",
        "module":  "clients",
        "permission":  "",
        "fields":  [
                       "firstName",
                       "lastName",
                       "email",
                       "phone",
                       "clientType",
                       "companyName",
                       "status"
                   ],
        "kind":  "single",
        "endpoint":  "/client/clients",
        "personal":  true
    },
    {
        "actor":  "client",
        "key":  "enquiries",
        "label":  "My enquiries",
        "path":  "/account/enquiries",
        "module":  "enquiries",
        "permission":  "enquiries",
        "fields":  [
                       "reference",
                       "subject",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "endpoint":  "/client/enquiries",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "appointments",
        "label":  "My appointments",
        "path":  "/account/appointments",
        "module":  "appointments",
        "permission":  "appointments",
        "fields":  [
                       "reference",
                       "startsAt",
                       "meetingMode",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/client/appointments",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "projects",
        "label":  "My projects",
        "path":  "/account/projects",
        "module":  "projects",
        "permission":  "projects",
        "fields":  [
                       "reference",
                       "name",
                       "progressPercent",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/client/projects",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "quotations",
        "label":  "My quotations",
        "path":  "/account/quotations",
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
        "endpoint":  "/client/quotations",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "invoices",
        "label":  "My invoices",
        "path":  "/account/invoices",
        "module":  "invoices",
        "permission":  "invoices",
        "fields":  [
                       "reference",
                       "invoiceNumber",
                       "currency",
                       "totalAmount",
                       "paidAmount",
                       "outstandingAmount",
                       "dueDate",
                       "status"
                   ],
        "kind":  "list",
        "endpoint":  "/client/invoices",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "payments",
        "label":  "Payment history",
        "path":  "/account/payments",
        "module":  "payments",
        "permission":  "payments",
        "fields":  [
                       "reference",
                       "paymentReference",
                       "currency",
                       "amount",
                       "method",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "endpoint":  "/client/payments",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "documents",
        "label":  "My documents",
        "path":  "/account/documents",
        "module":  "documents",
        "permission":  "documents",
        "fields":  [
                       "title",
                       "documentType",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "endpoint":  "/client/documents",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "notifications",
        "label":  "Notifications",
        "path":  "/account/notifications",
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
        "endpoint":  "/client/notifications",
        "personal":  true
    },
    {
        "actor":  "client",
        "key":  "construction",
        "label":  "Construction requests",
        "path":  "/account/construction",
        "module":  "construction",
        "permission":  "construction",
        "endpoint":  "/client/construction/requests",
        "fields":  [
                       "reference",
                       "title",
                       "subject",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "personal":  false
    },
    {
        "actor":  "client",
        "key":  "sales",
        "label":  "Property sales",
        "path":  "/account/sales",
        "module":  "property-sales",
        "permission":  "property-sales",
        "endpoint":  "/client/property-sales",
        "fields":  [
                       "reference",
                       "propertyTitle",
                       "currency",
                       "salePrice",
                       "status",
                       "createdAt"
                   ],
        "kind":  "list",
        "personal":  false
    }
]
.map(item => Object.freeze({
    ...item,
    fields: Object.freeze([...item.fields]),
})));
