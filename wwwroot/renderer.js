const GLASS_HALF_HEIGHT = 1.32;
const CAP_THICKNESS = 0.16;
const PARTICLE_COUNT = 84;
const DEFAULT_CAMERA_DISTANCE = 5.75;

export const HOURGLASS_STYLES = [
    { id: 'classic', label: 'Classic' },
    { id: 'frameless', label: 'Frameless' },
    { id: 'diamond', label: 'Diamond' },
    { id: 'celestial', label: 'Celestial' }
];

const STYLE_CONFIGS = {
    classic: {
        radialSegments: 56,
        flatShaded: false,
        metalDark: [0.22, 0.20, 0.21],
        metalBright: [0.78, 0.63, 0.43],
        innerRadius(u) {
            const s = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 0.85);
            return 0.044 + 0.635 * s + 0.436 * Math.pow(u, 3.0) * (1.0 - s);
        },
        outerOffset(u) {
            return 0.042 + 0.020 * Math.exp(-30.0 * u * u);
        }
    },
    frameless: {
        radialSegments: 56,
        flatShaded: false,
        metalDark: [0.58, 0.62, 0.68],
        metalBright: [0.88, 0.91, 0.96],
        innerRadius(u) {
            // Sleek elongated Scandinavian tulip silhouette
            const bell = Math.sin(Math.PI * Math.pow(u, 0.68));
            return 0.040 + 0.49 * Math.pow(bell, 0.92) + 0.50 * Math.pow(u, 2.4) * (1.0 - 0.62 * bell);
        },
        outerOffset(u) {
            return 0.046 + 0.030 * Math.pow(u, 4.0) + 0.016 * Math.exp(-28.0 * u * u);
        }
    },
    diamond: {
        radialSegments: 8,
        flatShaded: true,
        metalDark: [0.13, 0.14, 0.17],
        metalBright: [0.68, 0.75, 0.84],
        innerRadius(u) {
            // Crisp angular cut-gem profile with defined shoulder at u = 0.56
            if (u < 0.56) {
                const t = u / 0.56;
                return 0.046 + 0.64 * Math.pow(t, 0.88);
            }
            const t = (u - 0.56) / 0.44;
            return 0.686 - 0.236 * Math.pow(t, 1.05);
        },
        outerOffset(u) {
            return 0.048 + 0.018 * Math.exp(-25.0 * u * u);
        }
    },
    celestial: {
        radialSegments: 56,
        flatShaded: false,
        metalDark: [0.26, 0.21, 0.16],
        metalBright: [0.92, 0.76, 0.42],
        innerRadius(u) {
            // Twin spherical orb chambers
            const c = Math.max(0.0, 1.0 - Math.pow((u - 0.54) / 0.50, 2.0));
            const orb = Math.sqrt(c);
            const neckBlend = Math.exp(-22.0 * u * u);
            return 0.042 * neckBlend + (1.0 - neckBlend) * (0.06 + 0.59 * orb + 0.30 * Math.pow(u, 4.0));
        },
        outerOffset(u) {
            return 0.040 + 0.022 * Math.exp(-32.0 * u * u);
        }
    }
};

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function hexToRgbNormalized(hex) {
    const clean = (hex || '#E6B450').replace('#', '');
    if (clean.length !== 6) {
        return [0.90, 0.71, 0.31];
    }
    const num = parseInt(clean, 16);
    if (Number.isNaN(num)) {
        return [0.90, 0.71, 0.31];
    }
    return [
        ((num >> 16) & 255) / 255,
        ((num >> 8) & 255) / 255,
        (num & 255) / 255
    ];
}

function mat4Identity() {
    const m = new Float32Array(16);
    m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
    return m;
}

function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
        const b0 = b[col * 4 + 0];
        const b1 = b[col * 4 + 1];
        const b2 = b[col * 4 + 2];
        const b3 = b[col * 4 + 3];
        out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
}

function mat4Perspective(fovYRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovYRad * 0.5);
    const nf = 1.0 / (near - far);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
}

function mat4LookAt(eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const out = new Float32Array(16);
    out[0] = xx; out[4] = xy; out[8] = xz; out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[1] = yx; out[5] = yy; out[9] = yz; out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[2] = zx; out[6] = zy; out[10] = zz; out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[3] = 0;  out[7] = 0;  out[11] = 0;  out[15] = 1;
    return out;
}

function mat4RotateZ(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const out = mat4Identity();
    out[0] = c;  out[4] = -s;
    out[1] = s;  out[5] = c;
    return out;
}

function mat4RotateX(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const out = mat4Identity();
    out[5] = c;  out[9] = -s;
    out[6] = s;  out[10] = c;
    return out;
}

const SOLID_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aMeta;

uniform mat4 uViewProj;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vLocalPos;
out vec3 vNormal;
out vec3 vMeta;

void main() {
    vec4 worldPos = uModel * vec4(aPosition, 1.0);
    vWorldPos = worldPos.xyz;
    vLocalPos = aPosition;
    vNormal = normalize(mat3(uModel) * aNormal);
    vMeta = aMeta;
    gl_Position = uViewProj * worldPos;
}
`;

const SOLID_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vLocalPos;
in vec3 vNormal;
in vec3 vMeta;

uniform vec3 uCameraPos;
uniform vec3 uSandColor;
uniform vec3 uMetalDark;
uniform vec3 uMetalBright;
uniform float uTime;
uniform float uCompletionGlow;
uniform int uMaterialMode;

out vec4 fragColor;

float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
}

void main() {
    vec3 N = normalize(gl_FrontFacing ? vNormal : -vNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);

    vec3 L1 = normalize(vec3(0.58, 0.76, 0.62));
    vec3 L2 = normalize(vec3(-0.72, 0.32, 0.45));
    vec3 L3 = normalize(vec3(0.0, -0.85, 0.35));

    // Mode 0: Metallic / Anodized Frame
    if (uMaterialMode == 0) {
        float brushed = sin(vLocalPos.y * 190.0 + atan(vLocalPos.z, vLocalPos.x) * 12.0) * 0.022;
        vec3 baseMetal = mix(uMetalDark, uMetalBright, vMeta.x) + brushed;

        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);
        float spec1 = pow(max(dot(N, H1), 0.0), 52.0);
        float spec2 = pow(max(dot(N, H2), 0.0), 28.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

        vec3 color = baseMetal * (0.28 + 0.68 * diff1 + 0.32 * diff2)
                   + vec3(1.0, 0.97, 0.90) * (0.48 * spec1 + 0.20 * spec2)
                   + baseMetal * 0.35 * fresnel;
        fragColor = vec4(color, 1.0);
        return;
    }

    // Mode 1: Granular 3D Sand + Sparkle
    if (uMaterialMode == 1) {
        vec3 grainCoord = floor(vLocalPos * 95.0 + vec3(0.0, vMeta.y * uTime * 18.0, 0.0));
        float grain = hash31(grainCoord);
        float sparkleSeed = hash31(grainCoord * 1.73 + 7.1);

        vec3 sandBase = uSandColor * (0.86 + 0.28 * grain);
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);
        float bounce = max(dot(N, L3), 0.0);
        float wrap = max(dot(N, L1) * 0.5 + 0.5, 0.0);

        vec3 H1 = normalize(L1 + V);
        float microSpec = pow(max(dot(N, H1), 0.0), 22.0);
        float glint = step(0.965, sparkleSeed) * pow(max(dot(N, H1), 0.0), 8.0);

        vec3 color = sandBase * (0.30 + 0.58 * diff1 + 0.25 * diff2 + 0.18 * wrap + 0.10 * bounce)
                   + mix(uSandColor, vec3(1.0), 0.65) * (0.18 * microSpec + 0.55 * glint);

        color += uSandColor * (0.28 * uCompletionGlow);
        fragColor = vec4(color, 1.0);
        return;
    }

    // Mode 2: Dielectric Glass Bulb (Premultiplied Alpha)
    if (uMaterialMode == 2) {
        float ndotv = abs(dot(N, V));
        float fresnel = pow(1.0 - ndotv, 3.3);

        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);
        float spec1 = pow(max(dot(N, H1), 0.0), 135.0);
        float spec2 = pow(max(dot(N, H2), 0.0), 50.0);

        vec3 R = reflect(-V, N);
        float studioStrip = smoothstep(0.72, 0.96, dot(normalize(vec2(R.x, R.z) + vec2(1e-4)), normalize(vec2(0.75, 0.66))))
                          * (1.0 - abs(R.y) * 0.65);

        vec3 glassTint = mix(vec3(0.78, 0.90, 0.98), uSandColor * 0.4 + vec3(0.65), uCompletionGlow * 0.5);
        float baseAlpha = 0.058 + 0.35 * fresnel + 0.065 * studioStrip;
        vec3 specLight = vec3(1.0, 0.99, 0.97) * (0.94 * spec1 + 0.34 * spec2 + 0.15 * studioStrip)
                       + uSandColor * (0.24 * uCompletionGlow * fresnel);

        float outAlpha = clamp(baseAlpha + max(specLight.r, max(specLight.g, specLight.b)) * 0.72, 0.0, 0.96);
        vec3 premulRgb = glassTint * baseAlpha + specLight;
        fragColor = vec4(premulRgb, outAlpha);
        return;
    }

    // Mode 3: Soft Floating Shadow Disc (Premultiplied Alpha)
    float r = length(vLocalPos.xz);
    float shadow = smoothstep(1.15, 0.15, r) * 0.34;
    vec3 glowTint = uSandColor * (uCompletionGlow * 0.22 * smoothstep(1.2, 0.0, r));
    float a = clamp(shadow + uCompletionGlow * 0.12 * smoothstep(1.2, 0.0, r), 0.0, 0.55);
    fragColor = vec4(glowTint, a);
}
`;

const PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in float aSize;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uPixelRatio;

out float vSeed;

void main() {
    vec4 worldPos = uModel * vec4(aPosition, 1.0);
    gl_Position = uViewProj * worldPos;
    gl_PointSize = (aSize * uPixelRatio * 26.0) / max(gl_Position.w, 0.5);
    vSeed = aSize;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;

in float vSeed;
uniform vec3 uSandColor;

out vec4 fragColor;

void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float d = dot(uv, uv);
    if (d > 1.0) {
        discard;
    }
    float shade = 0.85 + 0.35 * (1.0 - d);
    vec3 col = mix(uSandColor * shade, vec3(1.0, 0.97, 0.88), 0.25 * (1.0 - d));
    float alpha = smoothstep(1.0, 0.35, d);
    fragColor = vec4(col * alpha, alpha);
}
`;

function compileShader(gl, type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Shader compilation failed: ${log}`);
    }
    return sh;
}

function createProgram(gl, vsSource, fsSource) {
    const prog = gl.createProgram();
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        throw new Error(`Program link failed: ${log}`);
    }
    return prog;
}

class MeshBuffer {
    constructor(gl, dynamic = false) {
        this.gl = gl;
        this.usage = dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW;
        this.vao = gl.createVertexArray();
        this.vbo = gl.createBuffer();
        this.ibo = gl.createBuffer();
        this.indexCount = 0;

        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        const stride = 9 * 4;
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
        gl.bindVertexArray(null);
    }

    upload(vertices, indices) {
        const gl = this.gl;
        this.indexCount = indices.length;
        if (this.indexCount === 0) {
            return;
        }
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, this.usage);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, this.usage);
        gl.bindVertexArray(null);
    }

    draw() {
        if (this.indexCount <= 0) {
            return;
        }
        const gl = this.gl;
        gl.bindVertexArray(this.vao);
        gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
    }
}

function buildLatheSection(verts, indices, profilePoints, radialSegments, meta = [0, 0, 0], flipNormals = false, flatShaded = false) {
    const ringCount = profilePoints.length;
    if (ringCount < 2) {
        return;
    }

    if (flatShaded) {
        for (let i = 0; i < ringCount - 1; i++) {
            const [r0, y0] = profilePoints[i];
            const [r1, y1] = profilePoints[i + 1];
            if (Math.hypot(r1 - r0, y1 - y0) < 1e-6) {
                continue;
            }

            for (let j = 0; j < radialSegments; j++) {
                const th0 = (j / radialSegments) * Math.PI * 2;
                const th1 = ((j + 1) / radialSegments) * Math.PI * 2;
                const c0 = Math.cos(th0), s0 = Math.sin(th0);
                const c1 = Math.cos(th1), s1 = Math.sin(th1);

                const p00 = [r0 * c0, y0, r0 * s0];
                const p10 = [r1 * c0, y1, r1 * s0];
                const p11 = [r1 * c1, y1, r1 * s1];
                const p01 = [r0 * c1, y0, r0 * s1];

                // Midpoint tangent vectors avoid degeneracy when r0 == 0 or r1 == 0
                const ux = (p10[0] + p11[0]) - (p00[0] + p01[0]);
                const uy = (p10[1] + p11[1]) - (p00[1] + p01[1]);
                const uz = (p10[2] + p11[2]) - (p00[2] + p01[2]);

                const vx = (p01[0] + p11[0]) - (p00[0] + p10[0]);
                const vy = (p01[1] + p11[1]) - (p00[1] + p10[1]);
                const vz = (p01[2] + p11[2]) - (p00[2] + p10[2]);

                let nx = uy * vz - uz * vy;
                let ny = uz * vx - ux * vz;
                let nz = ux * vy - uy * vx;
                const nLen = Math.hypot(nx, ny, nz) || 1;
                nx /= nLen; ny /= nLen; nz /= nLen;
                if (flipNormals) {
                    nx = -nx; ny = -ny; nz = -nz;
                }

                const baseV = verts.length / 9;
                for (const p of [p00, p10, p11, p01]) {
                    verts.push(p[0], p[1], p[2], nx, ny, nz, meta[0], meta[1], meta[2]);
                }

                if (!flipNormals) {
                    indices.push(baseV, baseV + 1, baseV + 3, baseV + 3, baseV + 1, baseV + 2);
                } else {
                    indices.push(baseV, baseV + 3, baseV + 1, baseV + 3, baseV + 2, baseV + 1);
                }
            }
        }
        return;
    }

    const baseVertex = verts.length / 9;
    for (let i = 0; i < ringCount; i++) {
        const [r, y] = profilePoints[i];
        const prev = profilePoints[Math.max(0, i - 1)];
        const next = profilePoints[Math.min(ringCount - 1, i + 1)];
        const dr = next[0] - prev[0];
        const dy = next[1] - prev[1];

        let nr = dy;
        let ny = -dr;
        const nLen = Math.hypot(nr, ny) || 1;
        nr /= nLen;
        ny /= nLen;
        if (flipNormals) {
            nr = -nr;
            ny = -ny;
        }

        for (let j = 0; j <= radialSegments; j++) {
            const theta = (j / radialSegments) * Math.PI * 2;
            const ct = Math.cos(theta);
            const st = Math.sin(theta);
            verts.push(
                r * ct, y, r * st,
                nr * ct, ny, nr * st,
                meta[0], meta[1], meta[2]
            );
        }
    }

    const stride = radialSegments + 1;
    for (let i = 0; i < ringCount - 1; i++) {
        for (let j = 0; j < radialSegments; j++) {
            const a = baseVertex + i * stride + j;
            const b = a + stride;
            const c = b + 1;
            const d = a + 1;
            if (!flipNormals) {
                indices.push(a, b, d, d, b, c);
            } else {
                indices.push(a, d, b, d, c, b);
            }
        }
    }
}

function buildTorusRing(verts, indices, majorR, tubeR, majorSegs, tubeSegs, transformPointFn, meta = [0.85, 0, 0]) {
    const baseV = verts.length / 9;
    for (let i = 0; i <= majorSegs; i++) {
        const u = (i / majorSegs) * Math.PI * 2;
        const cu = Math.cos(u);
        const su = Math.sin(u);

        for (let j = 0; j <= tubeSegs; j++) {
            const v = (j / tubeSegs) * Math.PI * 2;
            const cv = Math.cos(v);
            const sv = Math.sin(v);

            const px = (majorR + tubeR * cv) * cu;
            const py = (majorR + tubeR * cv) * su;
            const pz = tubeR * sv;

            const nx = cv * cu;
            const ny = cv * su;
            const nz = sv;

            const tp = transformPointFn(px, py, pz, false);
            const tn = transformPointFn(nx, ny, nz, true);
            verts.push(tp[0], tp[1], tp[2], tn[0], tn[1], tn[2], meta[0], meta[1], meta[2]);
        }
    }

    const stride = tubeSegs + 1;
    for (let i = 0; i < majorSegs; i++) {
        for (let j = 0; j < tubeSegs; j++) {
            const a = baseV + i * stride + j;
            const b = a + stride;
            const c = b + 1;
            const d = a + 1;
            indices.push(a, b, d, d, b, c);
        }
    }
}

export class HourglassRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        const gl = canvas.getContext('webgl2', {
            alpha: true,
            premultipliedAlpha: true,
            antialias: true,
            depth: true,
            preserveDrawingBuffer: true
        });
        if (!gl) {
            throw new Error('WebGL2 is required to render the 3D hourglass.');
        }
        this.gl = gl;

        this.solidProgram = createProgram(gl, SOLID_VS, SOLID_FS);
        this.particleProgram = createProgram(gl, PARTICLE_VS, PARTICLE_FS);

        this.solidUniforms = {
            uViewProj: gl.getUniformLocation(this.solidProgram, 'uViewProj'),
            uModel: gl.getUniformLocation(this.solidProgram, 'uModel'),
            uCameraPos: gl.getUniformLocation(this.solidProgram, 'uCameraPos'),
            uSandColor: gl.getUniformLocation(this.solidProgram, 'uSandColor'),
            uMetalDark: gl.getUniformLocation(this.solidProgram, 'uMetalDark'),
            uMetalBright: gl.getUniformLocation(this.solidProgram, 'uMetalBright'),
            uTime: gl.getUniformLocation(this.solidProgram, 'uTime'),
            uCompletionGlow: gl.getUniformLocation(this.solidProgram, 'uCompletionGlow'),
            uMaterialMode: gl.getUniformLocation(this.solidProgram, 'uMaterialMode')
        };

        this.particleUniforms = {
            uViewProj: gl.getUniformLocation(this.particleProgram, 'uViewProj'),
            uModel: gl.getUniformLocation(this.particleProgram, 'uModel'),
            uPixelRatio: gl.getUniformLocation(this.particleProgram, 'uPixelRatio'),
            uSandColor: gl.getUniformLocation(this.particleProgram, 'uSandColor')
        };

        // Camera & zoom state (zoomScale: 0.30 = tiny desktop ornament, 1.0 = default, 1.35 = closeup)
        this.yaw = 0.36;
        this.pitch = 0.16;
        this.zoomScale = 1.0;
        this.distance = DEFAULT_CAMERA_DISTANCE;

        // Style & visual state
        this.styleId = 'classic';
        this.sandColorRgb = hexToRgbNormalized('#E6B450');
        this.progress = 0.0;
        this.isFlowing = false;
        this.streamExtension = 0.0;
        this.completionPulse = 0.0;

        // Flip animation state
        this.flipActive = false;
        this.flipElapsed = 0.0;
        this.flipDuration = 0.68;
        this.flipStartProgress = 0.0;

        this.frameMesh = new MeshBuffer(gl, false);
        this.glassMesh = new MeshBuffer(gl, false);
        this.shadowMesh = new MeshBuffer(gl, false);
        this.upperSandMesh = new MeshBuffer(gl, true);
        this.lowerSandMesh = new MeshBuffer(gl, true);
        this.streamMesh = new MeshBuffer(gl, true);

        this._buildVolumeTables();
        this._buildStaticMeshes();
        this._initParticles();

        this._lastSandStateKey = '';
        this._lastTimestamp = performance.now();
        this.resize();
    }

    _styleConfig() {
        return STYLE_CONFIGS[this.styleId] || STYLE_CONFIGS.classic;
    }

    _innerRadius(absY) {
        const u = clamp(absY / GLASS_HALF_HEIGHT, 0, 1);
        return this._styleConfig().innerRadius(u);
    }

    _outerRadius(absY) {
        const u = clamp(absY / GLASS_HALF_HEIGHT, 0, 1);
        const cfg = this._styleConfig();
        return cfg.innerRadius(u) + cfg.outerOffset(u);
    }

    _buildVolumeTables() {
        const steps = 256;
        this.upperMinY = 0.018;
        this.upperMaxY = GLASS_HALF_HEIGHT * 0.90;
        this.upperHeights = new Float32Array(steps + 1);
        this.upperVolumes = new Float32Array(steps + 1);

        let cumVol = 0;
        const dy = (this.upperMaxY - this.upperMinY) / steps;
        for (let i = 0; i <= steps; i++) {
            const y = this.upperMinY + i * dy;
            this.upperHeights[i] = y;
            if (i > 0) {
                const yMid = y - dy * 0.5;
                const r = this._innerRadius(yMid) * 0.982;
                cumVol += Math.PI * r * r * dy;
            }
            this.upperVolumes[i] = cumVol;
        }
        this.totalSandVolume = cumVol || 1;

        this.lowerFloorY = -GLASS_HALF_HEIGHT * 0.982;
        this.lowerMaxY = -GLASS_HALF_HEIGHT * 0.14;
        this.lowerParams = new Float32Array(steps + 1);
        this.lowerVolumes = new Float32Array(steps + 1);

        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            this.lowerParams[i] = t;
            this.lowerVolumes[i] = this._computeLowerShapeVolume(t);
        }
        this.maxLowerTableVolume = this.lowerVolumes[steps] || 1;
    }

    _getLowerShapeMetrics(t) {
        const floorY = this.lowerFloorY;
        const maxWallY = this.lowerMaxY;

        if (t <= 0.12) {
            const k = t / 0.12;
            const floorR = this._innerRadius(Math.abs(floorY)) * 0.982;
            const baseR = floorR * Math.pow(k, 0.55);
            const coneH = baseR * 0.56;
            return {
                wallTopY: floorY,
                baseRadius: baseR,
                coneHeight: coneH,
                peakY: floorY + coneH
            };
        }

        const u = (t - 0.12) / 0.88;
        const wallTopY = floorY + u * (maxWallY - floorY);
        const wallR = this._innerRadius(Math.abs(wallTopY)) * 0.982;
        const flatten = 1.0 - Math.pow(u, 3.2) * 0.72;
        const maxAllowedPeak = -0.045;
        const coneH = Math.max(0, Math.min(wallR * 0.56 * flatten, maxAllowedPeak - wallTopY));

        return {
            wallTopY,
            baseRadius: wallR,
            coneHeight: coneH,
            peakY: wallTopY + coneH
        };
    }

    _computeLowerShapeVolume(t) {
        if (t <= 0) {
            return 0;
        }
        const m = this._getLowerShapeMetrics(t);
        let vol = 0;
        const slices = 48;
        if (m.wallTopY > this.lowerFloorY) {
            const dy = (m.wallTopY - this.lowerFloorY) / slices;
            for (let i = 0; i < slices; i++) {
                const y = this.lowerFloorY + (i + 0.5) * dy;
                const r = this._innerRadius(Math.abs(y)) * 0.982;
                vol += Math.PI * r * r * dy;
            }
        }
        vol += (1.0 / 3.0) * Math.PI * m.baseRadius * m.baseRadius * m.coneHeight;
        return vol;
    }

    _lookupUpperHeight(fraction) {
        const target = clamp(fraction, 0, 1) * this.totalSandVolume;
        let lo = 0;
        let hi = this.upperVolumes.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.upperVolumes[mid] < target) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if (lo === 0) {
            return this.upperHeights[0];
        }
        const v0 = this.upperVolumes[lo - 1];
        const v1 = this.upperVolumes[lo];
        const alpha = v1 > v0 ? (target - v0) / (v1 - v0) : 0;
        return this.upperHeights[lo - 1] + alpha * (this.upperHeights[lo] - this.upperHeights[lo - 1]);
    }

    _lookupLowerParam(fraction) {
        const target = clamp(fraction, 0, 1) * this.maxLowerTableVolume;
        let lo = 0;
        let hi = this.lowerVolumes.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.lowerVolumes[mid] < target) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if (lo === 0) {
            return 0;
        }
        const v0 = this.lowerVolumes[lo - 1];
        const v1 = this.lowerVolumes[lo];
        const alpha = v1 > v0 ? (target - v0) / (v1 - v0) : 0;
        return this.lowerParams[lo - 1] + alpha * (this.lowerParams[lo] - this.lowerParams[lo - 1]);
    }

    _buildStaticMeshes() {
        const cfg = this._styleConfig();
        const radialSegs = cfg.radialSegments;
        const flat = cfg.flatShaded;

        // 1. Glass bulb mesh (outer + inner surface)
        const gVerts = [];
        const gIdx = [];
        const outerPts = [];
        const innerPts = [];
        const samples = flat ? 38 : 92;
        for (let i = 0; i <= samples; i++) {
            const y = -GLASS_HALF_HEIGHT + (i / samples) * (2 * GLASS_HALF_HEIGHT);
            outerPts.push([this._outerRadius(Math.abs(y)), y]);
            innerPts.push([this._innerRadius(Math.abs(y)), y]);
        }
        buildLatheSection(gVerts, gIdx, outerPts, radialSegs, [0, 0, 0], false, flat);
        buildLatheSection(gVerts, gIdx, innerPts, radialSegs, [0, 0, 0], true, flat);
        this.glassMesh.upload(new Float32Array(gVerts), new Uint16Array(gIdx));

        // 2. Style-specific 3D Frame Mesh
        const fVerts = [];
        const fIdx = [];

        if (this.styleId === 'frameless') {
            this._appendFramelessCaps(fVerts, fIdx, radialSegs);
        } else if (this.styleId === 'diamond') {
            this._appendDiamondFrame(fVerts, fIdx, radialSegs);
        } else if (this.styleId === 'celestial') {
            this._appendCelestialFrame(fVerts, fIdx);
        } else {
            this._appendClassicFrame(fVerts, fIdx, radialSegs);
        }

        this.frameMesh.upload(new Float32Array(fVerts), new Uint16Array(fIdx));

        // 3. Soft contact shadow disc below base
        const sVerts = [];
        const sIdx = [];
        const shadowSegs = 48;
        const shadowRadius = this.styleId === 'frameless' ? 0.88 : 1.18;
        const shadowY = -(GLASS_HALF_HEIGHT + CAP_THICKNESS + 0.04);
        sVerts.push(0, shadowY, 0, 0, 1, 0, 0, 0, 0);
        for (let j = 0; j <= shadowSegs; j++) {
            const th = (j / shadowSegs) * Math.PI * 2;
            sVerts.push(Math.cos(th) * shadowRadius, shadowY, Math.sin(th) * shadowRadius, 0, 1, 0, 0, 0, 0);
        }
        for (let j = 1; j <= shadowSegs; j++) {
            sIdx.push(0, j + 1, j);
        }
        this.shadowMesh.upload(new Float32Array(sVerts), new Uint16Array(sIdx));
    }

    _appendClassicFrame(fVerts, fIdx, radialSegs) {
        const capR = 0.96;
        const innerCollarR = this._outerRadius(GLASS_HALF_HEIGHT) + 0.02;

        for (const sign of [1, -1]) {
            const yInner = sign * GLASS_HALF_HEIGHT;
            const yBevel = sign * (GLASS_HALF_HEIGHT + 0.035);
            const yOuter = sign * (GLASS_HALF_HEIGHT + CAP_THICKNESS);

            const capProfile = sign > 0
                ? [
                    [innerCollarR * 0.96, yInner - 0.04],
                    [innerCollarR + 0.05, yInner - 0.04],
                    [innerCollarR + 0.07, yInner],
                    [capR - 0.04, yInner],
                    [capR, yBevel],
                    [capR, yOuter - 0.025],
                    [capR - 0.035, yOuter],
                    [0.0, yOuter]
                ]
                : [
                    [0.0, yOuter],
                    [capR - 0.035, yOuter],
                    [capR, yOuter + 0.025],
                    [capR, yBevel],
                    [capR - 0.04, yInner],
                    [innerCollarR + 0.07, yInner],
                    [innerCollarR + 0.05, yInner + 0.04],
                    [innerCollarR * 0.96, yInner + 0.04]
                ];

            buildLatheSection(fVerts, fIdx, capProfile, radialSegs, [0.72, 0, 0], false, false);
        }

        const pillarAngles = [-Math.PI * 0.5, Math.PI * 0.14, Math.PI * 0.86];
        const pillarOrbitR = 0.85;
        const pillarSegs = 18;
        const pillarRings = 36;

        for (const ang of pillarAngles) {
            const cx = Math.cos(ang) * pillarOrbitR;
            const cz = Math.sin(ang) * pillarOrbitR;
            const baseV = fVerts.length / 9;

            for (let i = 0; i <= pillarRings; i++) {
                const v = i / pillarRings;
                const y = -GLASS_HALF_HEIGHT + v * (2 * GLASS_HALF_HEIGHT);
                const centerCollar = Math.exp(-Math.pow((v - 0.5) * 18.0, 2.0));
                const endCollar = Math.exp(-Math.pow(v * 18.0, 2.0)) + Math.exp(-Math.pow((1.0 - v) * 18.0, 2.0));
                const bead = 0.035 + 0.013 * centerCollar + 0.012 * endCollar;
                const metalTint = clamp(0.32 + 0.58 * (centerCollar + endCollar * 0.85), 0.0, 1.0);

                for (let j = 0; j <= pillarSegs; j++) {
                    const th = (j / pillarSegs) * Math.PI * 2;
                    const nx = Math.cos(th);
                    const nz = Math.sin(th);
                    fVerts.push(
                        cx + bead * nx, y, cz + bead * nz,
                        nx, 0, nz,
                        metalTint, 0, 0
                    );
                }
            }

            const pStride = pillarSegs + 1;
            for (let i = 0; i < pillarRings; i++) {
                for (let j = 0; j < pillarSegs; j++) {
                    const a = baseV + i * pStride + j;
                    const b = a + pStride;
                    const c = b + 1;
                    const d = a + 1;
                    fIdx.push(a, b, d, d, b, c);
                }
            }
        }
    }

    _appendFramelessCaps(fVerts, fIdx, radialSegs) {
        // Ultra-minimalist brushed silver end discs hugging the tulip rim (zero vertical pillars)
        const rimR = this._outerRadius(GLASS_HALF_HEIGHT) + 0.045;
        const capH = 0.065;

        for (const sign of [1, -1]) {
            const yInner = sign * GLASS_HALF_HEIGHT;
            const yOuter = sign * (GLASS_HALF_HEIGHT + capH);
            const capProfile = sign > 0
                ? [
                    [rimR * 0.88, yInner - 0.018],
                    [rimR, yInner],
                    [rimR, yOuter - 0.015],
                    [rimR - 0.02, yOuter],
                    [0.0, yOuter]
                ]
                : [
                    [0.0, yOuter],
                    [rimR - 0.02, yOuter],
                    [rimR, yOuter + 0.015],
                    [rimR, yInner],
                    [rimR * 0.88, yInner + 0.018]
                ];

            buildLatheSection(fVerts, fIdx, capProfile, radialSegs, [0.82, 0, 0], false, false);
        }
    }

    _appendDiamondFrame(fVerts, fIdx, radialSegs) {
        // Faceted octagonal obsidian-titanium caps + 4 geometric corner struts
        const capR = 0.92;
        const innerR = this._outerRadius(GLASS_HALF_HEIGHT) + 0.02;

        for (const sign of [1, -1]) {
            const yInner = sign * GLASS_HALF_HEIGHT;
            const yMid = sign * (GLASS_HALF_HEIGHT + CAP_THICKNESS * 0.55);
            const yOuter = sign * (GLASS_HALF_HEIGHT + CAP_THICKNESS);

            const capProfile = sign > 0
                ? [
                    [innerR * 0.96, yInner - 0.03],
                    [capR, yInner],
                    [capR, yMid],
                    [capR * 0.82, yOuter],
                    [0.0, yOuter]
                ]
                : [
                    [0.0, yOuter],
                    [capR * 0.82, yOuter],
                    [capR, yMid],
                    [capR, yInner],
                    [innerR * 0.96, yInner + 0.03]
                ];

            buildLatheSection(fVerts, fIdx, capProfile, radialSegs, [0.35, 0, 0], false, true);
        }

        // 4 hexagonal geometric struts positioned on diagonal corners
        const strutAngles = [Math.PI * 0.22, Math.PI * 0.78, -Math.PI * 0.22, -Math.PI * 0.78];
        const orbitR = 0.82;
        const strutSegs = 6;
        const strutR = 0.028;

        for (const ang of strutAngles) {
            const cx = Math.cos(ang) * orbitR;
            const cz = Math.sin(ang) * orbitR;

            for (let j = 0; j < strutSegs; j++) {
                const th0 = (j / strutSegs) * Math.PI * 2;
                const th1 = ((j + 1) / strutSegs) * Math.PI * 2;
                const x0 = cx + Math.cos(th0) * strutR, z0 = cz + Math.sin(th0) * strutR;
                const x1 = cx + Math.cos(th1) * strutR, z1 = cz + Math.sin(th1) * strutR;
                const nx = Math.cos((th0 + th1) * 0.5);
                const nz = Math.sin((th0 + th1) * 0.5);

                const baseV = fVerts.length / 9;
                fVerts.push(
                    x0, -GLASS_HALF_HEIGHT, z0, nx, 0, nz, 0.78, 0, 0,
                    x0,  GLASS_HALF_HEIGHT, z0, nx, 0, nz, 0.78, 0, 0,
                    x1,  GLASS_HALF_HEIGHT, z1, nx, 0, nz, 0.78, 0, 0,
                    x1, -GLASS_HALF_HEIGHT, z1, nx, 0, nz, 0.78, 0, 0
                );
                fIdx.push(baseV, baseV + 1, baseV + 3, baseV + 3, baseV + 1, baseV + 2);
            }
        }
    }

    _appendCelestialFrame(fVerts, fIdx) {
        // Stepped observatory end pedestals + grand vertical meridian ring + angled waist ring
        const pedR = 0.64;
        const innerR = this._outerRadius(GLASS_HALF_HEIGHT) + 0.015;
        const radialSegs = 56;

        for (const sign of [1, -1]) {
            const yInner = sign * GLASS_HALF_HEIGHT;
            const yStep = sign * (GLASS_HALF_HEIGHT + 0.07);
            const yOuter = sign * (GLASS_HALF_HEIGHT + CAP_THICKNESS);

            const pedProfile = sign > 0
                ? [
                    [innerR * 0.96, yInner - 0.03],
                    [pedR, yInner],
                    [pedR, yStep],
                    [pedR * 0.76, yStep],
                    [pedR * 0.72, yOuter],
                    [0.0, yOuter]
                ]
                : [
                    [0.0, yOuter],
                    [pedR * 0.72, yOuter],
                    [pedR * 0.76, yStep],
                    [pedR, yStep],
                    [pedR, yInner],
                    [innerR * 0.96, yInner + 0.03]
                ];

            buildLatheSection(fVerts, fIdx, pedProfile, radialSegs, [0.75, 0, 0], false, false);
        }

        // Outer elliptical meridian ring encircling the hourglass vertically
        const yawRing = -0.18;
        const cy = Math.cos(yawRing), sy = Math.sin(yawRing);
        buildTorusRing(
            fVerts, fIdx,
            GLASS_HALF_HEIGHT + CAP_THICKNESS * 0.55,
            0.034,
            72, 16,
            (x, y, z, isNormal) => {
                const sx = isNormal ? (x / 0.70) : (x * 0.70);
                return [sx * cy + z * sy, y, -sx * sy + z * cy];
            },
            [0.92, 0, 0]
        );

        // Tilted celestial equatorial ring around waist
        const tilt = 0.36;
        const ct = Math.cos(tilt), st = Math.sin(tilt);
        buildTorusRing(
            fVerts, fIdx,
            0.76,
            0.024,
            64, 14,
            (x, y, z) => [x, y * st + z * ct, -y * ct + z * st],
            [0.88, 0, 0]
        );
    }

    _initParticles() {
        const gl = this.gl;
        this.particles = [];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            this.particles.push({
                phase: Math.random(),
                speed: 0.85 + Math.random() * 0.55,
                angle: Math.random() * Math.PI * 2,
                spread: Math.random(),
                size: 0.14 + Math.random() * 0.14
            });
        }
        this.particleData = new Float32Array(PARTICLE_COUNT * 4);
        this.particleVao = gl.createVertexArray();
        this.particleVbo = gl.createBuffer();

        gl.bindVertexArray(this.particleVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
        gl.bufferData(gl.ARRAY_BUFFER, this.particleData.byteLength, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
        gl.bindVertexArray(null);
    }

    _rebuildDynamicSandMeshes(effectiveProgress, flowStrength, streamExt) {
        const fTop = clamp(1.0 - effectiveProgress, 0, 1);
        const fBot = clamp(effectiveProgress, 0, 1);
        const cfg = this._styleConfig();
        const radialSegs = cfg.radialSegments;
        const flat = cfg.flatShaded;

        const stateKey = `${this.styleId}_${fTop.toFixed(4)}_${flowStrength.toFixed(2)}_${streamExt.toFixed(3)}`;
        if (stateKey === this._lastSandStateKey) {
            return;
        }
        this._lastSandStateKey = stateKey;

        // 1. Upper sand mesh
        if (fTop > 0.0015) {
            const verts = [];
            const idx = [];
            const y0 = this.upperMinY;
            const y1 = this._lookupUpperHeight(fTop);
            const wallSteps = flat ? 18 : 26;
            const wallProfile = [[0.0, y0]];
            for (let i = 0; i <= wallSteps; i++) {
                const y = y0 + (i / wallSteps) * (y1 - y0);
                wallProfile.push([this._innerRadius(y) * 0.980, y]);
            }
            buildLatheSection(verts, idx, wallProfile, radialSegs, [0, 0, 0], false, flat);

            const rTop = this._innerRadius(y1) * 0.980;
            const funnelDepth = flowStrength * Math.min(0.13, (y1 - y0) * 0.46);
            const capRings = flat ? 5 : 8;
            const capProfile = [];
            for (let i = capRings; i >= 0; i--) {
                const s = i / capRings;
                const r = rTop * s;
                const y = y1 - funnelDepth * (1.0 - Math.pow(s, 1.65));
                capProfile.push([r, y]);
            }
            buildLatheSection(verts, idx, capProfile, radialSegs, [0, 0, 0], false, flat);
            this.upperSandMesh.upload(new Float32Array(verts), new Uint16Array(idx));
        } else {
            this.upperSandMesh.indexCount = 0;
        }

        // 2. Lower sand mesh
        let lowerPeakY = this.lowerFloorY;
        if (fBot > 0.001) {
            const verts = [];
            const idx = [];
            const t = this._lookupLowerParam(fBot);
            const m = this._getLowerShapeMetrics(t);
            lowerPeakY = m.peakY;

            const profile = [];
            if (m.wallTopY > this.lowerFloorY + 0.002) {
                profile.push([0.0, this.lowerFloorY]);
                const wallSteps = flat ? 18 : 26;
                for (let i = 0; i <= wallSteps; i++) {
                    const y = this.lowerFloorY + (i / wallSteps) * (m.wallTopY - this.lowerFloorY);
                    profile.push([this._innerRadius(Math.abs(y)) * 0.980, y]);
                }
            } else {
                profile.push([0.0, this.lowerFloorY]);
                profile.push([m.baseRadius, this.lowerFloorY]);
            }

            const coneRings = flat ? 6 : 10;
            for (let i = coneRings - 1; i >= 0; i--) {
                const s = i / coneRings;
                const r = m.baseRadius * s;
                const smoothPeak = 1.0 - Math.pow(s, 1.12);
                const y = m.wallTopY + m.coneHeight * smoothPeak;
                profile.push([r, y]);
            }

            buildLatheSection(verts, idx, profile, radialSegs, [0, 0, 0], false, flat);
            this.lowerSandMesh.upload(new Float32Array(verts), new Uint16Array(idx));
        } else {
            this.lowerSandMesh.indexCount = 0;
        }
        this.currentLowerPeakY = lowerPeakY;

        // 3. Falling sand stream cylinder
        if (flowStrength > 0.02 && streamExt > 0.01 && fTop > 0.0015) {
            const topY = 0.025;
            const bottomY = topY + (lowerPeakY - topY) * streamExt;
            const streamR = 0.019 * (0.55 + 0.45 * flowStrength);
            const sVerts = [];
            const sIdx = [];
            const segs = 14;
            const profile = [
                [streamR * 0.72, bottomY],
                [streamR * 0.90, (topY + bottomY) * 0.5],
                [streamR * 1.25, topY]
            ];
            buildLatheSection(sVerts, sIdx, profile, segs, [0, 1.0, 0], false, false);
            this.streamMesh.upload(new Float32Array(sVerts), new Uint16Array(sIdx));
        } else {
            this.streamMesh.indexCount = 0;
        }
    }

    _updateParticles(dt, flowStrength) {
        this.activeParticleCount = 0;
        if (flowStrength <= 0.05 || this.progress >= 0.999) {
            return;
        }

        const topY = 0.02;
        const hitY = this.currentLowerPeakY ?? this.lowerFloorY;
        const dropHeight = Math.max(0.05, topY - hitY);

        let writeIdx = 0;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const p = this.particles[i];
            p.phase = (p.phase + dt * p.speed * 1.45) % 1.0;

            let x = 0;
            let y = 0;
            let z = 0;

            if (p.phase < 0.78) {
                const u = p.phase / 0.78;
                if (u > this.streamExtension) {
                    continue;
                }
                y = topY - Math.pow(u, 1.35) * dropHeight;
                const jitter = 0.012 + 0.014 * u * p.spread;
                x = Math.cos(p.angle) * jitter;
                z = Math.sin(p.angle) * jitter;
            } else {
                if (this.streamExtension < 0.95) {
                    continue;
                }
                const b = (p.phase - 0.78) / 0.22;
                const radial = b * (0.04 + 0.14 * p.spread);
                const arc = Math.sin(b * Math.PI) * 0.035 * p.spread;
                x = Math.cos(p.angle) * radial;
                z = Math.sin(p.angle) * radial;
                y = hitY + arc - radial * 0.48;
            }

            this.particleData[writeIdx * 4 + 0] = x;
            this.particleData[writeIdx * 4 + 1] = y;
            this.particleData[writeIdx * 4 + 2] = z;
            this.particleData[writeIdx * 4 + 3] = p.size;
            writeIdx++;
        }

        this.activeParticleCount = writeIdx;
        if (writeIdx > 0) {
            const gl = this.gl;
            gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData.subarray(0, writeIdx * 4));
        }
    }

    setStyle(styleId) {
        const nextId = STYLE_CONFIGS[styleId] ? styleId : 'classic';
        if (nextId === this.styleId) {
            return;
        }
        this.styleId = nextId;
        this._buildVolumeTables();
        this._buildStaticMeshes();
        this._lastSandStateKey = '';
    }

    setSandColor(hex) {
        this.sandColorRgb = hexToRgbNormalized(hex);
    }

    setZoomScale(scale) {
        this.zoomScale = clamp(scale, 0.12, 1.35);
        this.distance = DEFAULT_CAMERA_DISTANCE / this.zoomScale;
    }

    getZoomScale() {
        return this.zoomScale;
    }

    setTimerVisualState({ progress, isFlowing, justCompleted }) {
        this.progress = clamp(progress, 0, 1);
        this.isFlowing = Boolean(isFlowing);
        if (justCompleted) {
            this.completionPulse = 1.0;
        }
    }

    triggerFlipAnimation(fromProgress) {
        this.flipActive = true;
        this.flipElapsed = 0.0;
        this.flipStartProgress = clamp(fromProgress, 0, 1);
        this.streamExtension = 0.0;
    }

    orbit(deltaX, deltaY) {
        this.yaw += deltaX * 0.009;
        this.pitch = clamp(this.pitch + deltaY * 0.007, -0.68, 0.78);
    }

    zoomByWheel(deltaWheel) {
        const factor = Math.exp(-deltaWheel * 0.0011);
        this.setZoomScale(this.zoomScale * factor);
        return this.zoomScale;
    }

    resetCamera() {
        this.yaw = 0.36;
        this.pitch = 0.16;
        this.setZoomScale(1.0);
    }

    isPointNearHourglass(clientX, clientY) {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            return false;
        }
        const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
        const scale = Math.max(0.22, this.zoomScale);
        return Math.abs(nx) <= 0.56 * scale && Math.abs(ny) <= 0.74 * scale;
    }

    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
        const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        this.pixelRatio = dpr;
    }

    render(nowMs) {
        this.resize();
        const dt = clamp((nowMs - this._lastTimestamp) * 0.001, 0.0005, 0.05);
        this._lastTimestamp = nowMs;

        let modelMatrix = mat4Identity();
        let displayProgress = this.progress;
        let flowStrength = (this.isFlowing && this.progress < 1.0 && !this.flipActive) ? 1.0 : 0.0;

        if (this.flipActive) {
            this.flipElapsed += dt;
            const raw = clamp(this.flipElapsed / this.flipDuration, 0, 1);
            const eased = raw < 0.5
                ? 4 * raw * raw * raw
                : 1 - Math.pow(-2 * raw + 2, 3) / 2;

            const angleZ = eased * Math.PI;
            const tiltX = Math.sin(raw * Math.PI) * 0.18;
            modelMatrix = mat4Multiply(mat4RotateX(tiltX), mat4RotateZ(angleZ));

            displayProgress = this.flipStartProgress + (1.0 - this.flipStartProgress) * eased;
            flowStrength = 0.0;

            if (raw >= 1.0) {
                this.flipActive = false;
                modelMatrix = mat4Identity();
                displayProgress = this.progress;
            }
        }

        if (flowStrength > 0.5) {
            this.streamExtension = Math.min(1.0, this.streamExtension + dt * 4.5);
        } else {
            this.streamExtension = Math.max(0.0, this.streamExtension - dt * 6.0);
        }

        if (this.completionPulse > 0) {
            this.completionPulse = Math.max(0, this.completionPulse - dt * 0.55);
        }

        this._rebuildDynamicSandMeshes(displayProgress, flowStrength, this.streamExtension);
        this._updateParticles(dt, flowStrength);

        const gl = this.gl;
        const cfg = this._styleConfig();
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const aspect = this.canvas.width / Math.max(1, this.canvas.height);
        const proj = mat4Perspective((38 * Math.PI) / 180, aspect, 0.2, 90.0);

        const idleYaw = this.yaw + Math.sin(nowMs * 0.00055) * 0.035;
        const cp = Math.cos(this.pitch);
        const eye = [
            Math.sin(idleYaw) * cp * this.distance,
            Math.sin(this.pitch) * this.distance + 0.06,
            Math.cos(idleYaw) * cp * this.distance
        ];
        const view = mat4LookAt(eye, [0, 0.0, 0], [0, 1, 0]);
        const viewProj = mat4Multiply(proj, view);

        const glow = Math.sin(this.completionPulse * Math.PI * 3.0) * 0.5 + 0.5;
        const completionGlow = this.completionPulse > 0 ? glow * this.completionPulse : 0.0;

        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        gl.useProgram(this.solidProgram);
        gl.uniformMatrix4fv(this.solidUniforms.uViewProj, false, viewProj);
        gl.uniform3fv(this.solidUniforms.uCameraPos, eye);
        gl.uniform3fv(this.solidUniforms.uSandColor, this.sandColorRgb);
        gl.uniform3fv(this.solidUniforms.uMetalDark, cfg.metalDark);
        gl.uniform3fv(this.solidUniforms.uMetalBright, cfg.metalBright);
        gl.uniform1f(this.solidUniforms.uTime, nowMs * 0.001);
        gl.uniform1f(this.solidUniforms.uCompletionGlow, completionGlow);

        // 1. Floating shadow disc
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.uniformMatrix4fv(this.solidUniforms.uModel, false, mat4Identity());
        gl.uniform1i(this.solidUniforms.uMaterialMode, 3);
        this.shadowMesh.draw();

        // 2. Opaque Frame + Sand meshes
        gl.depthMask(true);
        gl.uniformMatrix4fv(this.solidUniforms.uModel, false, modelMatrix);

        gl.uniform1i(this.solidUniforms.uMaterialMode, 0);
        this.frameMesh.draw();

        gl.uniform1i(this.solidUniforms.uMaterialMode, 1);
        this.upperSandMesh.draw();
        this.lowerSandMesh.draw();
        this.streamMesh.draw();

        // 3. Falling sand particles
        if (this.activeParticleCount > 0 && !this.flipActive) {
            gl.useProgram(this.particleProgram);
            gl.uniformMatrix4fv(this.particleUniforms.uViewProj, false, viewProj);
            gl.uniformMatrix4fv(this.particleUniforms.uModel, false, modelMatrix);
            gl.uniform1f(this.particleUniforms.uPixelRatio, this.pixelRatio);
            gl.uniform3fv(this.particleUniforms.uSandColor, this.sandColorRgb);
            gl.bindVertexArray(this.particleVao);
            gl.drawArrays(gl.POINTS, 0, this.activeParticleCount);
            gl.bindVertexArray(null);
        }

        // 4. Two-pass transparent glass bulb
        gl.useProgram(this.solidProgram);
        gl.uniform1i(this.solidUniforms.uMaterialMode, 2);
        gl.depthMask(false);
        gl.enable(gl.CULL_FACE);

        gl.cullFace(gl.FRONT);
        this.glassMesh.draw();

        gl.cullFace(gl.BACK);
        this.glassMesh.draw();

        gl.depthMask(true);
        gl.disable(gl.CULL_FACE);
    }
}
