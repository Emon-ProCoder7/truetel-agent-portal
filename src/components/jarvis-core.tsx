"use client";
/* eslint-disable react-hooks/immutability, react-hooks/refs, react-hooks/purity, react-hooks/use-memo -- three.js objects are mutated inside useFrame by design (React Three Fiber pattern). */

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { AGENTS, SYSTEMS } from "@/lib/catalogue";
import { useStore } from "@/lib/store";
import type { AgentLive, AgentStatus } from "@/lib/types";

// The console core: a globe with a warm ember heart, tilted rings that never stop turning with
// the agents riding on them, the connected systems on an outer ring, and a platform of bars that
// rise with activity. A beam fires from an agent to a system only when a real step arrives.

const CYAN = new THREE.Color("#5fe3f5");
const CYAN_DIM = new THREE.Color("#2b8fa3");
const AMBER = new THREE.Color("#ffa94d");
const RED = new THREE.Color("#ff6a55");
const IDLE = new THREE.Color("#6b8a96");

const STATUS_COLOR: Record<AgentStatus, THREE.Color> = { working: CYAN, waiting: AMBER, blocked: RED, idle: IDLE };

const RINGS = [
  { r: 2.3, tilt: new THREE.Euler(0.42, 0, 0.22), speed: 0.2 },
  { r: 2.8, tilt: new THREE.Euler(-0.55, 0.3, -0.38), speed: -0.14 },
  { r: 3.3, tilt: new THREE.Euler(1.2, -0.2, 0.12), speed: 0.1 },
];
const SYS_R = 4.5;
const SYS_Y = -0.2;
const PLATFORM_Y = -2.45;

let glowTex: THREE.Texture | null = null;
function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.2, "rgba(255,255,255,0.55)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.12)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

function circlePts(r: number, seg = 160, from = 0, to = Math.PI * 2) {
  return Array.from({ length: seg + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / seg;
    return new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r);
  });
}
function line(pts: THREE.Vector3[], color: THREE.Color, opacity: number) {
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, opacity, ...add }));
}

function Stars({ reduced }: { reduced: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    const n = 900;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 7 + Math.random() * 11;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.6, r * Math.sin(ph) * Math.sin(th)], i * 3);
      const c = Math.random() < 0.08 ? AMBER : CYAN_DIM;
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  useFrame((_, dt) => {
    if (ref.current && !reduced) ref.current.rotation.y += dt * 0.008;
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial size={0.045} vertexColors sizeAttenuation opacity={0.75} {...add} />
    </points>
  );
}

const fresnel = {
  uniforms: { uColor: { value: CYAN.clone() } },
  vertexShader: `varying vec3 vN; varying vec3 vV;
    void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
    void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.4); float a = f*0.85 + 0.035; gl_FragColor = vec4(uColor*a, a); }`,
};

function Globe({ reduced, heat }: { reduced: boolean; heat: MutableRefObject<number> }) {
  const spin = useRef<THREE.Group>(null);
  const ember = useRef<THREE.Sprite>(null);
  const emberCore = useRef<THREE.Mesh>(null);
  const grid = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const R = 1.5;
    for (let lat = -60; lat <= 60; lat += 20) {
      const y = Math.sin((lat * Math.PI) / 180) * R;
      const rr = Math.cos((lat * Math.PI) / 180) * R;
      const c = circlePts(rr, 96);
      for (let i = 0; i < c.length - 1; i++) pts.push(c[i].clone().setY(y), c[i + 1].clone().setY(y));
    }
    for (let lon = 0; lon < 180; lon += 20) {
      const a = (lon * Math.PI) / 180;
      for (let i = 0; i < 96; i++) {
        const t0 = (i / 96) * Math.PI * 2;
        const t1 = ((i + 1) / 96) * Math.PI * 2;
        const p = (t: number) => new THREE.Vector3(Math.cos(t) * Math.cos(a) * R, Math.sin(t) * R, Math.cos(t) * Math.sin(a) * R);
        pts.push(p(t0), p(t1));
      }
    }
    return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: CYAN, opacity: 0.2, ...add }));
  }, []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (spin.current && !reduced) spin.current.rotation.y += dt * 0.12;
    heat.current = Math.max(0, heat.current - dt * 0.35);
    const beat = reduced ? 0.5 : (Math.sin(t * 2.1) + 1) / 2;
    const k = 1 + beat * 0.12 + heat.current * 0.5;
    ember.current?.scale.setScalar(2.1 * k);
    emberCore.current?.scale.setScalar(1 + heat.current * 0.25);
  });

  return (
    <group>
      <group ref={spin}>
        <primitive object={grid} />
      </group>
      <mesh>
        <sphereGeometry args={[1.52, 64, 48]} />
        <shaderMaterial args={[{ ...fresnel, ...add, side: THREE.FrontSide }]} />
      </mesh>
      <mesh ref={emberCore}>
        <sphereGeometry args={[0.26, 32, 16]} />
        <meshBasicMaterial color={"#ffd9a8"} />
      </mesh>
      <sprite ref={ember}>
        <spriteMaterial map={glow()} color={AMBER} {...add} opacity={0.95} />
      </sprite>
      <sprite scale={5.2}>
        <spriteMaterial map={glow()} color={CYAN_DIM} {...add} opacity={0.22} />
      </sprite>
    </group>
  );
}

function OrbitRing({ r, tilt, speed, reduced, children }: { r: number; tilt: THREE.Euler; speed: number; reduced: boolean; children?: React.ReactNode }) {
  const spin = useRef<THREE.Group>(null);
  const objs = useMemo(() => {
    const g = new THREE.Group();
    g.add(line(circlePts(r), CYAN, 0.32));
    g.add(line(circlePts(r * 1.012, 40, 0.2, 1.3), CYAN, 0.85));
    g.add(line(circlePts(r * 1.012, 30, 3.4, 4.1), CYAN, 0.7));
    const ticks: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const len = i % 4 === 0 ? 0.12 : 0.05;
      ticks.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * (r + len), 0, Math.sin(a) * (r + len)));
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), new THREE.LineBasicMaterial({ color: CYAN, opacity: 0.35, ...add })));
    return g;
  }, [r]);
  useFrame((_, dt) => {
    if (spin.current && !reduced) spin.current.rotation.y += dt * speed;
  });
  return (
    <group rotation={tilt}>
      <group ref={spin}>
        <primitive object={objs} />
        {children}
      </group>
    </group>
  );
}

function AgentNode({ live, angle, r, anchor, reduced }: { live: AgentLive; angle: number; r: number; anchor: (o: THREE.Object3D | null) => void; reduced: boolean }) {
  const halo = useRef<THREE.Sprite>(null);
  const color = STATUS_COLOR[live.status];
  useFrame(({ clock }) => {
    if (!halo.current) return;
    const k = live.status === "working" && !reduced ? 1 + ((Math.sin(clock.elapsedTime * 4) + 1) / 2) * 0.5 : 1;
    halo.current.scale.setScalar((live.status === "idle" ? 0.55 : 0.9) * k);
  });
  return (
    <group position={[Math.cos(angle) * r, 0, Math.sin(angle) * r]} ref={anchor}>
      <mesh>
        <sphereGeometry args={[0.075, 20, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <sprite ref={halo}>
        <spriteMaterial map={glow()} color={color} {...add} opacity={live.status === "idle" ? 0.4 : 0.9} />
      </sprite>
    </group>
  );
}

function Systems({ positions, hot }: { positions: THREE.Vector3[]; hot: Set<string> }) {
  const ring = useMemo(() => {
    const g = new THREE.Group();
    g.add(line(circlePts(SYS_R, 200), CYAN, 0.22));
    const dash: THREE.Vector3[] = [];
    for (let i = 0; i < 120; i += 2) {
      const a0 = (i / 120) * Math.PI * 2;
      const a1 = ((i + 0.6) / 120) * Math.PI * 2;
      const R = SYS_R + 0.18;
      dash.push(new THREE.Vector3(Math.cos(a0) * R, 0, Math.sin(a0) * R), new THREE.Vector3(Math.cos(a1) * R, 0, Math.sin(a1) * R));
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(dash), new THREE.LineBasicMaterial({ color: CYAN, opacity: 0.25, ...add })));
    g.position.y = SYS_Y;
    return g;
  }, []);
  return (
    <group>
      <primitive object={ring} />
      {SYSTEMS.map((s, i) => {
        const on = hot.has(s.id);
        return (
          <group key={s.id} position={positions[i]}>
            <mesh rotation={[0, Math.PI / 4, 0]}>
              <octahedronGeometry args={[on ? 0.13 : 0.09, 0]} />
              <meshBasicMaterial color={on ? AMBER : CYAN} wireframe={!on} />
            </mesh>
            <sprite scale={on ? 1.4 : 0.55}>
              <spriteMaterial map={glow()} color={on ? AMBER : CYAN} {...add} opacity={on ? 0.9 : 0.35} />
            </sprite>
          </group>
        );
      })}
    </group>
  );
}

function Platform({ reduced, heat }: { reduced: boolean; heat: MutableRefObject<number> }) {
  const N = 120;
  const bars = useRef<THREE.InstancedMesh>(null);
  const sweep = useRef<THREE.Mesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const rings = useMemo(() => {
    const g = new THREE.Group();
    [1.1, 2.0, 2.9, 3.7].forEach((r, i) => g.add(line(circlePts(r, 160), CYAN, i === 3 ? 0.45 : 0.2)));
    const spokes: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      spokes.push(new THREE.Vector3(Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1), new THREE.Vector3(Math.cos(a) * 2.9, 0, Math.sin(a) * 2.9));
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spokes), new THREE.LineBasicMaterial({ color: CYAN, opacity: 0.08, ...add })));
    g.position.y = PLATFORM_Y;
    return g;
  }, []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (sweep.current && !reduced) sweep.current.rotation.z -= dt * 0.9;
    const m = bars.current;
    if (!m) return;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const wave = reduced ? 0.4 : 0.5 + 0.5 * Math.sin(t * 1.7 + i * 0.45) * Math.sin(t * 0.6 + i * 0.13);
      const h = 0.08 + wave * 0.42 + heat.current * (0.4 + 0.4 * Math.sin(i * 1.7 + t * 6));
      dummy.position.set(Math.cos(a) * 3.45, PLATFORM_Y + h / 2, Math.sin(a) * 3.45);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={rings} />
      <mesh ref={sweep} rotation={[-Math.PI / 2, 0, 0]} position={[0, PLATFORM_Y + 0.01, 0]}>
        <circleGeometry args={[3.7, 48, 0, 0.55]} />
        <meshBasicMaterial color={CYAN} opacity={0.1} side={THREE.DoubleSide} {...add} />
      </mesh>
      <instancedMesh ref={bars} args={[undefined, undefined, N]}>
        <boxGeometry args={[0.028, 1, 0.028]} />
        <meshBasicMaterial color={AMBER} opacity={0.8} {...add} />
      </instancedMesh>
    </group>
  );
}

type Beam = { from: THREE.Object3D; to: THREE.Vector3; t0: number };

function Beams({ queue, reduced }: { queue: MutableRefObject<Beam[]>; reduced: boolean }) {
  const POOL = 8;
  const heads = useRef<(THREE.Sprite | null)[]>([]);
  const trails = useMemo(
    () =>
      Array.from({ length: POOL }, () => {
        const g = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 32 }, () => new THREE.Vector3()));
        const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: AMBER, opacity: 0, ...add }));
        l.frustumCulled = false;
        return l;
      }),
    [],
  );
  const a = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    queue.current = queue.current.filter((b) => now - b.t0 < 2.2);
    for (let i = 0; i < POOL; i++) {
      const b = queue.current[i];
      const head = heads.current[i];
      const trail = trails[i];
      const mat = trail.material as THREE.LineBasicMaterial;
      if (!b || !head) {
        if (head) head.visible = false;
        mat.opacity = 0;
        continue;
      }
      b.from.getWorldPosition(a);
      const mid = a.clone().add(b.to).multiplyScalar(0.5);
      mid.y += 1.4;
      const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.to);
      const p = Math.min(1, (now - b.t0) / (reduced ? 0.01 : 1.1));
      const e = 1 - Math.pow(1 - p, 3);
      const pos = trail.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let k = 0; k < 32; k++) {
        const v = curve.getPoint((k / 31) * e);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
      pos.needsUpdate = true;
      const fade = now - b.t0 > 1.2 ? Math.max(0, 1 - (now - b.t0 - 1.2) / 1) : 1;
      mat.opacity = 0.9 * fade;
      head.visible = p < 1;
      head.position.copy(curve.getPoint(e));
    }
  });
  return (
    <>
      {trails.map((t, i) => (
        <primitive key={i} object={t} />
      ))}
      {Array.from({ length: POOL }, (_, i) => (
        <sprite key={i} ref={(el) => void (heads.current[i] = el)} scale={0.55} visible={false}>
          <spriteMaterial map={glow()} color={AMBER} {...add} />
        </sprite>
      ))}
    </>
  );
}

type Anchor = { el: HTMLElement | null; get?: () => THREE.Object3D | null | undefined; pos?: THREE.Vector3 };

function Rig({ anchors, reduced }: { anchors: MutableRefObject<Anchor[]>; reduced: boolean }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  const ang = useRef(0.35);
  useFrame(({ clock }, dt) => {
    if (!reduced) ang.current += dt * 0.035;
    const fit = Math.max(1, 1.5 / (size.width / size.height));
    const R = 10.8 * fit;
    const t = clock.elapsedTime;
    camera.position.set(Math.sin(ang.current) * R, 2.3 * fit + (reduced ? 0 : Math.sin(t * 0.25) * 0.25), Math.cos(ang.current) * R);
    camera.lookAt(0, -0.55, 0);
    for (const a of anchors.current) {
      if (!a?.el) continue;
      const obj = a.get?.();
      if (obj) obj.getWorldPosition(v);
      else if (a.pos) v.copy(a.pos);
      else continue;
      v.project(camera);
      const behind = v.z > 1;
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      a.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      a.el.style.opacity = behind ? "0" : "1";
      a.el.style.zIndex = String(Math.round((1 - v.z) * 10000));
    }
  });
  return null;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setR(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

export function JarvisCore({ className = "" }: { className?: string }) {
  const { agents, pulse } = useStore();
  const router = useRouter();
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [hot, setHot] = useState<Set<string>>(new Set());
  const heat = useRef(0);
  const beams = useRef<Beam[]>([]);
  const clockRef = useRef<THREE.Clock | null>(null);
  const agentObjs = useRef<Record<string, THREE.Object3D | null>>({});
  const anchors = useRef<Anchor[]>([]);

  const sysPos = useMemo(
    () => SYSTEMS.map((_, i) => {
      const a = (i / SYSTEMS.length) * Math.PI * 2 + 0.3;
      return new THREE.Vector3(Math.cos(a) * SYS_R, SYS_Y, Math.sin(a) * SYS_R);
    }),
    [],
  );
  const placement = useMemo(
    () =>
      AGENTS.map((a, i) => {
        const ring = i % RINGS.length;
        const members = AGENTS.filter((_, j) => j % RINGS.length === ring).length;
        const slot = Math.floor(i / RINGS.length);
        // Even spacing on each ring, each ring offset so nodes start apart.
        return { slug: a.slug, ring, angle: (slot / members) * Math.PI * 2 + ring * 2.1 };
      }),
    [],
  );

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting && !document.hidden));
    io.observe(el);
    const vis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  // A real step: beam from the agent to the system it touched, and the platform surges.
  useEffect(() => {
    if (!pulse) return;
    heat.current = Math.min(1.4, heat.current + 0.8);
    const from = agentObjs.current[pulse.agent];
    const si = SYSTEMS.findIndex((s) => s.id === pulse.system);
    if (from && si >= 0 && clockRef.current) {
      beams.current.push({ from, to: sysPos[si], t0: clockRef.current.elapsedTime });
      const id = SYSTEMS[si].id;
      setHot((h) => new Set(h).add(id));
      const t = setTimeout(() => setHot((h) => {
        const n = new Set(h);
        n.delete(id);
        return n;
      }), 2600);
      return () => clearTimeout(t);
    }
  }, [pulse, sysPos]);

  let i = 0;
  const slot = (a: Omit<Anchor, "el">) => {
    const k = i++;
    return (el: HTMLElement | null) => {
      anchors.current[k] = { ...anchors.current[k], ...a, el };
    };
  };

  return (
    <div ref={wrap} className={`relative overflow-hidden ${className}`}>
      <Canvas
        frameloop={visible ? "always" : "never"}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        camera={{ fov: 38, near: 0.1, far: 80, position: [0, 2.3, 10.2] }}
        onCreated={({ clock }) => {
          clockRef.current = clock;
        }}
        aria-hidden
      >
        <Stars reduced={reduced} />
        <Globe reduced={reduced} heat={heat} />
        {RINGS.map((ring, ri) => (
          <OrbitRing key={ri} r={ring.r} tilt={ring.tilt} speed={ring.speed} reduced={reduced}>
            {placement
              .filter((p) => p.ring === ri)
              .map((p) => (
                <AgentNode
                  key={p.slug}
                  live={agents[p.slug]}
                  angle={p.angle}
                  r={ring.r}
                  reduced={reduced}
                  anchor={(o) => {
                    agentObjs.current[p.slug] = o;
                  }}
                />
              ))}
          </OrbitRing>
        ))}
        <Systems positions={sysPos} hot={hot} />
        <Platform reduced={reduced} heat={heat} />
        <Beams queue={beams} reduced={reduced} />
        <Rig anchors={anchors} reduced={reduced} />
      </Canvas>

      <div className="pointer-events-none absolute inset-0">
        {SYSTEMS.map((s, si) => (
          <div key={s.id} ref={slot({ pos: sysPos[si] })} style={{ opacity: 0 }} className="absolute top-0 left-0 will-change-transform">
            <span
              className={`absolute top-3 left-0 -translate-x-1/2 font-mono text-[10px] tracking-[0.16em] whitespace-nowrap uppercase transition-colors duration-200 ${
                hot.has(s.id) ? "text-wait" : "text-ink-3"
              }`}
            >
              {s.name}
            </span>
          </div>
        ))}
        {AGENTS.map((a) => {
          const live = agents[a.slug];
          return (
            <div
              key={a.slug}
              data-slug={a.slug}
              ref={(el) => {
                const k = AGENTS.indexOf(a) + SYSTEMS.length;
                anchors.current[k] = { el, get: () => agentObjs.current[a.slug] };
              }}
              style={{ opacity: 0 }}
              className="absolute top-0 left-0 transition-opacity duration-300 will-change-transform"
            >
              <button
                type="button"
                onClick={() => router.push(`/agents?a=${a.slug}`)}
                className="pointer-events-auto absolute bottom-2.5 left-2.5 flex items-center gap-1.5 whitespace-nowrap"
                aria-label={`${a.name}: ${live.status}. ${live.summary}`}
              >
                <span className="bg-rule h-px w-3" aria-hidden />
                <span
                  className={`border px-1.5 py-0.5 font-mono text-[10.5px] tracking-[0.12em] uppercase bg-void/75 ${
                    live.status === "working"
                      ? "border-live/50 text-live"
                      : live.status === "waiting"
                        ? "border-wait/50 text-wait"
                        : live.status === "blocked"
                          ? "border-stop/50 text-stop"
                          : "border-rule-2 text-ink-2"
                  }`}
                >
                  {a.name}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
