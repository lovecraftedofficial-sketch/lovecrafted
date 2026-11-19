/**
 * Image utilities — client-side only for Phase 1.
 * Temporary browser object URLs. No uploads. No cloud storage.
 * Backend Phase 2 will replace this with real server-side validated uploads.
 */

export const ACCEPTED_IMAGE_MIME = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
];
export const ACCEPTED_IMAGE_EXT = [
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".avif",
];
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB soft cap Phase 1

export function isAcceptedImageFile(file) {
    if (!file) return false;
    const nameOk = ACCEPTED_IMAGE_EXT.some((ext) =>
        (file.name || "").toLowerCase().endsWith(ext),
    );
    const mimeOk = ACCEPTED_IMAGE_MIME.includes(file.type || "");
    return nameOk || mimeOk;
}

/**
 * Create a temporary browser-only object URL for a local image file.
 * Callers MUST call revokeLocalImage(previousValue) when replacing/unmounting
 * to avoid memory leaks.
 * Returns { ok, value | error }.
 */
export function createLocalImage(file) {
    if (!isAcceptedImageFile(file)) {
        return {
            ok: false,
            error: "Only JPG, PNG, WEBP, GIF, or AVIF images are supported.",
        };
    }
    if (file.size > MAX_IMAGE_BYTES) {
        return { ok: false, error: "Image exceeds the 8 MB Phase 1 limit." };
    }
    const url = URL.createObjectURL(file);
    return {
        ok: true,
        value: {
            kind: "local",
            url,
            name: file.name,
            mime: file.type || "image/jpeg",
            size: file.size,
        },
    };
}

export function revokeLocalImage(value) {
    if (value && value.kind === "local" && value.url) {
        try {
            URL.revokeObjectURL(value.url);
        } catch {
            /* ignore */
        }
    }
}

export function validateImageMagicBytes(file) {
    if (!file) return Promise.resolve(false);
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const arr = new Uint8Array(e.target.result);
            if (arr.length < 4) return resolve(false);
            // JPEG: FF D8 FF
            if (arr[0] === 0xff && arr[1] === 0xd8 && arr[2] === 0xff) return resolve(true);
            // PNG: 89 50 4E 47
            if (arr[0] === 0x89 && arr[1] === 0x50 && arr[2] === 0x4e && arr[3] === 0x47) return resolve(true);
            // GIF: 47 49 46 38 ('GIF8')
            if (arr[0] === 0x47 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x38) return resolve(true);
            // WEBP: RIFF...WEBP
            if (arr[0] === 0x52 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x46) {
                if (arr.length >= 12 && arr[8] === 0x57 && arr[9] === 0x45 && arr[10] === 0x42 && arr[11] === 0x50) {
                    return resolve(true);
                }
            }
            // AVIF / HEIF: ftyp
            if (arr.length >= 12 && arr[4] === 0x66 && arr[5] === 0x74 && arr[6] === 0x79 && arr[7] === 0x70) {
                return resolve(true);
            }
            resolve(false);
        };
        reader.onerror = () => resolve(false);
        reader.readAsArrayBuffer(file.slice(0, 32));
    });
}

/**
 * Compress an uploaded image file into a compact Base64 JPEG Data URL
 * that can be safely persisted in localStorage and rendered across preview/live.
 */
export async function compressImageToDataUrl(file, maxWidth = 1200, maxHeight = 1200, quality = 0.82) {
    if (!file) throw new Error("No file selected");
    if (!isAcceptedImageFile(file)) {
        throw new Error("Only JPG, PNG, WEBP, GIF, or AVIF images are supported.");
    }
    const isValidBytes = await validateImageMagicBytes(file);
    if (!isValidBytes) {
        throw new Error("Invalid or corrupted image format. Please select a genuine photo file.");
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Failed to read file from device storage."));
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = () => reject(new Error("Failed to process image"));
            img.onload = () => {
                let { width, height } = img;
                if (width > maxWidth || height > maxHeight) {
                    if (width > height) {
                        height = Math.round((height * maxWidth) / width);
                        width = maxWidth;
                    } else {
                        width = Math.round((width * maxHeight) / height);
                        height = maxHeight;
                    }
                }
                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL("image/jpeg", quality);
                resolve(dataUrl);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

/**
 * Resolve an image field value (used by templates) to a plain src string.
 * Accepts:
 *   - null/undefined         → null
 *   - string                 → returned as-is (e.g. Unsplash URL, or data:image/jpeg;base64,...)
 *   - { kind: "url", url }   → returns url
 *   - { kind: "local", url } → returns url (temp object URL)
 */
export function resolveImage(value) {
    if (!value) return null;
    if (typeof value === "string") return value;
    if (value.url) return value.url;
    return null;
}
