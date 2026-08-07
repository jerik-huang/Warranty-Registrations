import apiClient from './client'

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
  return apiClient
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
