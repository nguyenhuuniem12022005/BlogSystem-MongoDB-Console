# Blog System — MongoDB Schema Design

Dự án cơ sở dữ liệu MongoDB cho hệ thống Blog với 9 collections, schema validation đầy đủ và dữ liệu mẫu.

---

## 📁 Cấu trúc file

| File | Mô tả |
|------|-------|
| `01_create_collections.js` | Tạo 9 collections với JSON Schema Validation |
| `02_create_indexes.js` | Tạo Unique Index + Performance Index |
| `03_seed_data.js` | Nạp dữ liệu mẫu có liên kết |
| `04_sample_queries.js` | Các query mẫu theo từng nghiệp vụ |
| `05_drop_database.js` | ⚠️ Reset toàn bộ database (Development only) |

---

## 🚀 Hướng dẫn chạy

### Yêu cầu
- MongoDB đang chạy (local hoặc MongoDB Atlas)
- `mongosh` đã được cài đặt

### Thứ tự thực thi

```bash
# Bước 1: Tạo collections và schema validation
mongosh < 01_create_collections.js

# Bước 2: Tạo indexes
mongosh < 02_create_indexes.js

# Bước 3: Nạp dữ liệu mẫu
mongosh < 03_seed_data.js

# Bước 4 (tuỳ chọn): Chạy các query mẫu
mongosh < 04_sample_queries.js
```

### Nếu muốn reset và bắt đầu lại

```bash
mongosh < 05_drop_database.js
```

---

## 🗂️ Tổng quan 9 Collections

| Collection | Chiến lược | Design Pattern | Unique Index |
|---|---|---|---|
| `users` | Embedding | Embedded Sub-document (profile) | `email` |
| `categories` | Referencing | — | `name`, `slug` |
| `tags` | Referencing | — | `name`, `slug` |
| `posts` | Mixed | Extended Reference + Embedded (moderation) | `slug` |
| `comments` | Bounded Embedding | Subset Pattern (max 50 replies) | — |
| `likes` | Referencing | Compound Unique Index | `{post_id, user_id}` |
| `bookmarks` | Referencing | Compound Unique Index | `{user_id, post_id}` |
| `media` | Mixed | Two-way Referencing + Embedded (dimensions) | — |
| `postRevisions` | Referencing | Versioning Pattern | `{post_id, version}` |

---

## 🔗 Sơ đồ quan hệ

```
Users ──(1:N)──> Posts ──(1:N)──> Comments ──(1:N embed, max 50)──> Replies
  │                │
  │                ├──(N:N ref)──> Tags
  │                ├──(1:N ref)──> Likes
  │                ├──(N:N 2-way)──> Media
  │                └──(1:N ref)──> PostRevisions
  │
  ├──(1:N)──> Bookmarks
  ├──(1:N)──> Media (uploaded_by)
  └──(moderation via embed)──> Posts.moderation

Posts ──(N:1)──> Categories
```

---

## 📊 Quy trình kiểm duyệt bài viết

```
User đăng bài → status: "pending"
                     ↓
              Admin duyệt
            ↙              ↘
  status: "published"   status: "rejected"
  published_at: now()   rejection_reason: "..."
```

---

## ⚙️ Validation Rules tóm tắt

| Collection | Các ràng buộc chính |
|---|---|
| `users` | Email regex; password ≥ 8 ký tự; role enum (user/admin) |
| `categories` | Slug regex; name 2–50 ký tự |
| `tags` | Slug regex; name 1–30 ký tự |
| `posts` | Status enum; title 5–200 ký tự; content ≥ 50 ký tự |
| `comments` | Content 1–1000 ký tự; replies maxItems 50 |
| `likes` | post_id, user_id là bắt buộc |
| `bookmarks` | user_id, post_id là bắt buộc |
| `media` | file_type enum; file_size ≤ 100MB; mime_type regex |
| `postRevisions` | version ≥ 1; edit_summary ≤ 200 ký tự |

> Tất cả collections dùng `validationLevel: "strict"` và `validationAction: "error"`
