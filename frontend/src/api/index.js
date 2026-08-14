import apiClient, { userClient } from './client'

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Get the public form configuration (enabled fields + options).
 * GET /api/form
 * @returns {Promise<Array>} Array of form field objects
 */
export function getPublicForm() {
  return apiClient.get('/api/form').then((res) => res.data)
}

/**
 * Submit a warranty registration.
 * POST /api/warranty-registrations
 * @param {Object} answers - { field_key: value }
 * @returns {Promise<Object>} { id, message }
 */
export function submitWarranty(answers) {
  // Use the user client so a logged-in end-user's JWT is attached and the
  // backend links the record to their account; anonymous submissions work too
  // (no token is sent).
  return userClient
    .post('/api/warranty-registrations', { answers })
    .then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Admin Auth API
// ---------------------------------------------------------------------------

/**
 * Admin login.
 * POST /api/admin/login (form-urlencoded: username, password)
 * @param {string} username
 * @param {string} password
 * @returns {Promise<Object>} { access_token, token_type }
 */
export function adminLogin(username, password) {
  const params = new URLSearchParams()
  params.append('username', username)
  params.append('password', password)
  // The axios instance defaults to application/json, but this endpoint
  // (OAuth2PasswordRequestForm) requires form-urlencoded. Override the
  // Content-Type per-request so the body is parsed correctly server-side.
  return apiClient
    .post('/api/admin/login', params, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    .then((res) => res.data)
}

/**
 * Admin logout.
 * POST /api/admin/logout
 * @returns {Promise<Object>} { message }
 */
export function adminLogout() {
  return apiClient.post('/api/admin/logout').then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Admin Warranty API
// ---------------------------------------------------------------------------

/**
 * List warranty registrations (paginated + filtered).
 * GET /api/admin/warranties
 * @param {Object} params - { page, page_size, start_date, end_date, keyword, platform, product }
 * @returns {Promise<Object>} { total, page, page_size, items }
 */
export function getWarranties(params = {}) {
  return apiClient
    .get('/api/admin/warranties', { params })
    .then((res) => res.data)
}

/**
 * Get warranty registration detail.
 * GET /api/admin/warranties/{id}
 * @param {number} id
 * @returns {Promise<Object>} WarrantyDetailOut
 */
export function getWarrantyDetail(id) {
  return apiClient
    .get(`/api/admin/warranties/${id}`)
    .then((res) => res.data)
}

/**
 * Export warranty registrations as a file (CSV or XLSX).
 * GET /api/admin/warranties/export
 * Triggers a browser download via a Blob URL. Requires `warranty:export`.
 * @param {Object} params - { keyword, platform, product, start_date, end_date }
 * @param {'csv'|'xlsx'} format
 * @returns {Promise<boolean>} true on success
 */
export function exportWarranties(params = {}, format = 'csv') {
  return apiClient
    .get('/api/admin/warranties/export', {
      params: { ...params, format },
      responseType: 'blob',
    })
    .then((res) => {
      const blob = res.data
      const url = window.URL.createObjectURL(blob)
      const ext = format === 'xlsx' ? 'xlsx' : 'csv'
      const stamp = new Date()
        .toISOString()
        .slice(0, 19)
        .replace(/[-:T]/g, '')
      const a = document.createElement('a')
      a.href = url
      a.download = `warranty_export_${stamp}.${ext}`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.URL.revokeObjectURL(url)
      return true
    })
}

/**
 * Create a warranty registration (admin).
 * POST /api/admin/warranties
 * @param {Object} answers - { field_key: value } (same shape as public submit)
 * @returns {Promise<Object>} { id, message }
 */
export function createWarranty(answers) {
  return apiClient
    .post('/api/admin/warranties', { answers })
    .then((res) => res.data)
}

/**
 * Update a warranty registration (admin).
 * PUT /api/admin/warranties/{id}
 * @param {number} id
 * @param {Object} body - WarrantyUpdate { name?, email?, phone?, platform_value?, product_value?, sn_code?, answers_json? }
 * @returns {Promise<Object>} WarrantyDetailOut
 */
export function updateWarranty(id, body) {
  return apiClient
    .put(`/api/admin/warranties/${id}`, body)
    .then((res) => res.data)
}

/**
 * Delete a warranty registration (admin).
 * DELETE /api/admin/warranties/{id}
 * @param {number} id
 * @returns {Promise<Object>} { message }
 */
export function deleteWarranty(id) {
  return apiClient.delete(`/api/admin/warranties/${id}`).then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Admin Audit Log API
// ---------------------------------------------------------------------------

/**
 * List audit logs (paginated + filtered).
 * GET /api/admin/audit-logs
 * @param {Object} params - { page, page_size, action, actor_type, actor_name, start_date, end_date }
 * @returns {Promise<Object>} { total, page, page_size, items }
 */
export function getAuditLogs(params = {}) {
  return apiClient
    .get('/api/admin/audit-logs', { params })
    .then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Admin Roles & Permissions API
// ---------------------------------------------------------------------------

/**
 * List roles and their effective permission codes.
 * GET /api/admin/roles
 * @returns {Promise<Array>} [{ code, name, description, is_system, permissions }]
 */
export function getRoles() {
  return apiClient.get('/api/admin/roles').then((res) => res.data)
}

/**
 * Submit a new role (pending approval).
 * POST /api/admin/roles
 * @param {{code:string, name?:string, description?:string, permissions:string[]}} data
 */
export function createRole(data) {
  return apiClient.post('/api/admin/roles', data).then((res) => res.data)
}

/**
 * Submit a role info update (pending approval).
 * PUT /api/admin/roles/{id}
 * @param {number} id
 * @param {{name?:string, description?:string}} data
 */
export function updateRole(id, data) {
  return apiClient.put(`/api/admin/roles/${id}`, data).then((res) => res.data)
}

/**
 * Submit a role permission-set change (pending approval).
 * PUT /api/admin/roles/{id}/permissions
 * @param {number} id
 * @param {string[]} permissions
 */
export function updateRolePermissions(id, permissions) {
  return apiClient
    .put(`/api/admin/roles/${id}/permissions`, { permissions })
    .then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Admin account management API (all writes go through approval workflow)
// ---------------------------------------------------------------------------

/**
 * List admin accounts.
 * GET /api/admin/admins
 * @returns {Promise<Array>} [{ id, username, enabled, role_code, role_name }]
 */
export function getAdmins() {
  return apiClient.get('/api/admin/admins').then((res) => res.data)
}

/**
 * Submit a new admin account (pending approval).
 * POST /api/admin/admins
 * @param {{username:string, password:string, role_code?:string, enabled:boolean}} data
 */
export function createAdmin(data) {
  return apiClient.post('/api/admin/admins', data).then((res) => res.data)
}

/**
 * Submit an admin update (pending approval).
 * PUT /api/admin/admins/{id}
 * @param {number} id
 * @param {{enabled?:boolean, role_code?:string, new_password?:string}} data
 */
export function updateAdmin(id, data) {
  return apiClient.put(`/api/admin/admins/${id}`, data).then((res) => res.data)
}

/**
 * Change the CURRENT admin's own password (self-service).
 * PUT /api/admin/me/password
 * @param {string} currentPassword
 * @param {string} newPassword
 */
export function changeMyPassword(currentPassword, newPassword) {
  return apiClient
    .put('/api/admin/me/password', {
      current_password: currentPassword,
      new_password: newPassword,
    })
    .then((res) => res.data)
}

/**
 * Request deletion of a viewer admin account (pending approval, super_admin only).
 * DELETE /api/admin/admins/{id}
 * @param {number} id
 */
export function deleteAdmin(id) {
  return apiClient.delete(`/api/admin/admins/${id}`).then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Approval workflow API
// ---------------------------------------------------------------------------

/**
 * List approval requests.
 * GET /api/admin/approval-requests?status=
 * @param {string} [status] pending | approved | rejected
 * @returns {Promise<Array>}
 */
export function getApprovalRequests(status) {
  return apiClient
    .get('/api/admin/approval-requests', { params: status ? { status } : {} })
    .then((res) => res.data)
}

/**
 * Approve a pending request (super_admin only). Applies the change.
 * POST /api/admin/approval-requests/{id}/approve
 * @param {number} id
 * @param {string} [note]
 */
export function approveRequest(id, note) {
  return apiClient
    .post(`/api/admin/approval-requests/${id}/approve`, { note: note || '' })
    .then((res) => res.data)
}

/**
 * Reject a pending request (super_admin only).
 * POST /api/admin/approval-requests/{id}/reject
 * @param {number} id
 * @param {string} [note]
 */
export function rejectRequest(id, note) {
  return apiClient
    .post(`/api/admin/approval-requests/${id}/reject`, { note: note || '' })
    .then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Admin Form Configuration API
// ---------------------------------------------------------------------------

/**
 * Get all form fields (including disabled).
 * GET /api/admin/form-fields
 * @returns {Promise<Array>} Array of FormFieldOut
 */
export function getFormFields() {
  return apiClient.get('/api/admin/form-fields').then((res) => res.data)
}

/**
 * Create a new form field.
 * POST /api/admin/form-fields
 * @param {Object} data - { field_key, label, field_type, required, enabled, sort_order, placeholder, help_text }
 * @returns {Promise<Object>} FormFieldOut
 */
export function createFormField(data) {
  return apiClient.post('/api/admin/form-fields', data).then((res) => res.data)
}

/**
 * Update a form field (partial update).
 * PATCH /api/admin/form-fields/{id}
 * @param {number} id
 * @param {Object} data - { label, field_type, required, enabled, sort_order, placeholder, help_text }
 * @returns {Promise<Object>} FormFieldOut
 */
export function updateFormField(id, data) {
  return apiClient
    .patch(`/api/admin/form-fields/${id}`, data)
    .then((res) => res.data)
}

/**
 * Add an option to a field.
 * POST /api/admin/form-fields/{id}/options
 * @param {number} fieldId
 * @param {Object} data - { option_value, option_label, enabled, sort_order }
 * @returns {Promise<Object>} FieldOptionOut
 */
export function createFieldOption(fieldId, data) {
  return apiClient
    .post(`/api/admin/form-fields/${fieldId}/options`, data)
    .then((res) => res.data)
}

/**
 * Update a field option (partial update).
 * PATCH /api/admin/field-options/{id}
 * @param {number} id - Option ID
 * @param {Object} data - { option_label, enabled, sort_order }
 * @returns {Promise<Object>} FieldOptionOut
 */
export function updateFieldOption(id, data) {
  return apiClient
    .patch(`/api/admin/field-options/${id}`, data)
    .then((res) => res.data)
}

// ---------------------------------------------------------------------------
// Regular user (普通用户) Auth API  — uses userClient (isolated from admin)
// ---------------------------------------------------------------------------

/**
 * Register a new regular user account.
 * POST /api/auth/register
 * @param {Object} data - { email, password, display_name }
 * @returns {Promise<Object>} UserRegisterOut (includes dev verify_token)
 */
export function userRegister(data) {
  return userClient.post('/api/auth/register', data).then((res) => res.data)
}

/**
 * User login (OAuth2PasswordRequestForm: username = email).
 * POST /api/auth/login
 * @param {string} email
 * @param {string} password
 * @returns {Promise<Object>} { access_token, token_type, role, permissions }
 */
export function userLogin(email, password) {
  const params = new URLSearchParams()
  params.append('username', email)
  params.append('password', password)
  return userClient
    .post('/api/auth/login', params, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    .then((res) => res.data)
}

/**
 * Get the current user's profile.
 * GET /api/auth/me
 * @returns {Promise<Object>} UserMeOut
 */
export function getUserMe() {
  return userClient.get('/api/auth/me').then((res) => res.data)
}

/**
 * Request a password reset. The reset token is never returned in the response
 * (it would be emailed in production). The response is identical for registered
 * and unregistered emails to prevent account enumeration.
 * POST /api/auth/forgot-password
 * @param {string} email
 * @returns {Promise<Object>} { message }
 */
export function userForgotPassword(email) {
  return userClient
    .post('/api/auth/forgot-password', { email })
    .then((res) => res.data)
}

/**
 * User logout. Revokes the current JWT server-side (so it cannot be reused
 * after logout) and clears local state.
 * POST /api/auth/logout
 * @returns {Promise<Object>} { message }
 */
export function userLogout() {
  return userClient.post('/api/auth/logout').then((res) => res.data)
}

/**
 * Reset password using a token.
 * POST /api/auth/reset-password
 * @param {string} token
 * @param {string} newPassword
 * @returns {Promise<Object>} { message }
 */
export function userResetPassword(token, newPassword) {
  return userClient
    .post('/api/auth/reset-password', { token, new_password: newPassword })
    .then((res) => res.data)
}

/**
 * Verify email using a token.
 * POST /api/auth/verify-email
 * @param {string} token
 * @returns {Promise<Object>} { message, email }
 */
export function userVerifyEmail(token) {
  return userClient
    .post('/api/auth/verify-email', { token })
    .then((res) => res.data)
}

/**
 * List the current user's warranty registrations (分页).
 * GET /api/auth/my-warranties
 * @param {Object} params - { page, page_size }
 * @returns {Promise<Object>} { total, page, page_size, items }
 */
export function getMyWarranties(params = {}) {
  return userClient
    .get('/api/auth/my-warranties', { params })
    .then((res) => res.data)
}

/**
 * Get the original values of one of the current user's own registrations.
 * GET /api/auth/my-warranties/{id}
 * @param {number|string} id
 * @returns {Promise<Object>} serialized registration
 */
export function getUserWarrantyDetail(id) {
  return userClient
    .get(`/api/auth/my-warranties/${id}`)
    .then((res) => res.data)
}

/**
 * Update one of the current user's own registrations.
 * PUT /api/auth/my-warranties/{id}
 * @param {number|string} id
 * @param {Object} answers - { field_key: value }
 * @returns {Promise<Object>} serialized registration
 */
export function updateUserWarranty(id, answers) {
  return userClient
    .put(`/api/auth/my-warranties/${id}`, { answers })
    .then((res) => res.data)
}

/**
 * Delete one of the current user's own registrations.
 * DELETE /api/auth/my-warranties/{id}
 * @param {number|string} id
 * @returns {Promise<Object>} { message }
 */
export function deleteUserWarranty(id) {
  return userClient
    .delete(`/api/auth/my-warranties/${id}`)
    .then((res) => res.data)
}

/**
 * Permanently delete the current user's own account (self-service).
 * Requires the current password for identity verification, then clears linked
 * PII from warranty records, invalidates all sessions, and removes the account.
 * DELETE /api/auth/account
 * @param {string} password - current password (identity verification)
 * @returns {Promise<Object>} { message }
 */
export function deleteUserAccount(password) {
  return userClient
    .delete('/api/auth/account', { data: { password } })
    .then((res) => res.data)
}
