/**
 * The CV (`/cv.html`, and the PDF made from it by `npm run cv:pdf`: run that after a change here).
 *
 * This mirrors the owner's private CV source, `chuanhan1013/cv-private` (`src/general.tex`):
 * same core entries and wording, with additional online projects. When that file changes, update this
 * one to match. The phone number is never published here. Since Dec 2026 `general.tex` is the
 * standard CV, including the A*STAR IAIC internship.
 */
export interface CvEntry {
  /** Bold heading, left. */
  title: string;
  /** Right of the heading (dates, or place for education/work). */
  right: string;
  /** Second line, left (degree, lab, role). */
  sub?: string;
  /** Second line, right (place, advisor, dates). */
  subRight?: string;
  /** Small note under the entry. */
  note?: string;
  bullets?: string[];
}

export const cv = {
  title: 'Chuan-Han Li — CV',
  summary:
    'NUS MSc Robotics student focused on manipulation, motion planning, robot learning, and hardware–software integration.',
  sections: [
    {
      heading: 'Education',
      entries: [
        {
          title: 'National University of Singapore (NUS)',
          right: 'Expected Dec 2027',
          sub: 'M.Sc. in Robotics',
          subRight: 'Singapore',
        },
        {
          title: 'National Taiwan University (NTU)',
          right: 'Jun 2026',
          sub: 'B.S. in Biomechatronics Engineering, GPA: 3.75/4.3',
          subRight: 'Taipei, Taiwan',
          note: 'Specialization Program Certificates: Artificial Intelligence; Mechatronics and Control. Fu Bell Award (2022): department’s top-ranked incoming student.',
        },
      ],
    },
    {
      heading: 'Work Experience',
      entries: [
        {
          title: 'A*STAR · Institute of Advanced Intelligence and Computing (IAIC)',
          right: 'Singapore',
          sub: 'Robotics Research Intern · Embodied AI & Robotics',
          subRight: 'Nov 2026–Present',
          bullets: [
            'Integrate and test an end-to-end robotic panel removal workflow in ROS 2, from LiDAR mapping and mobile base motion to manipulation with force feedback.',
            'Improve RGB-D vision-based localisation of disassembly targets to guide robotic manipulation.',
          ],
        },
        {
          title: 'ChainSea Information Integration Co. Ltd.',
          right: 'Taipei, Taiwan',
          sub: 'AI Engineering Intern (R&D)',
          subRight: 'Jul 2025–Jul 2026',
          bullets: [
            'Delivered full-stack AI tools for test generation and validation; reduced time to the first executable unit-test suite from weeks to ~1 day.',
            'Built HAN-Agents with persistent memory, AST code graphs, multi-agent task orchestration and automated quality checks.',
          ],
        },
      ],
    },
    {
      heading: 'Research Experience',
      entries: [
        {
          title: 'DRL-Based Collision-Free Motion Planning in Dynamic Environments',
          right: 'Singapore',
          sub: 'Advanced Robotics Centre, NUS · Advisor: Prof. Marcelo H. Ang Jr.',
          subRight: 'Jul 2026–Present',
          bullets: [
            'Developing risk-aware switching between reaching and learned avoidance policies for a 7-DoF arm around moving obstacles.',
            'Implemented link-centric obstacle representations and exact whole-arm collision checks on the lab’s arm model; trained and compared policies in closed-loop simulation.',
          ],
        },
        {
          title: 'Multimodal Visual–Thermal Fertility Detection',
          right: 'Taipei, Taiwan',
          sub: 'Lab of Machine Learning and Machine Vision, NTU · Advisor: Prof. Yan-Fu Kuo',
          subRight: 'Sep 2024–Dec 2025',
          bullets: [
            'Built a visible–thermal imaging setup and two-stage pipeline: YOLOv8n egg detection/cropping followed by ResNet18 classification. Used 4,290 eggs, each imaged in visible and thermal light and labelled by researchers at the Eastern Region Branch, Taiwan Livestock Research Institute, Ministry of Agriculture; achieved ~93% accuracy through multimodal fusion.',
            'Presented the work at ACPA 2025 as an extended abstract and oral presentation.',
          ],
        },
      ],
    },
    {
      heading: 'Selected Robotics & Mechatronics Projects',
      entries: [
        {
          title: 'Language-Guided Humanoid Manipulation',
          right: 'NUS | Fall 2026',
          bullets: [
            'Owned execution and integrated language grounding, task planning and visual verification on a simulated Unitree G1.',
            'Validated 24/24 English/Chinese tasks in MuJoCo, evaluating the complete instruction-to-placement pipeline.',
          ],
        },
        {
          title: 'CatchPoint — Recoverability-Aware Balance Assistance',
          right: 'NUS | Fall 2026',
          bullets: [
            'Designed capture-point control for hands-off recovery, pelvic assistance or harness catch. In 2,000 pendulum-model perturbations, recovery without a catch was 54.6% vs 9.6% for a threshold lock at a matched ~5% fall rate.',
          ],
        },
        {
          title: 'Quadruped Locomotion — RL Reproduction & Isaac Lab Port',
          right: 'NTU | Spring 2026',
          bullets: [
            'Reproduced torque-based locomotion (SATA, RSS 2025) with 48 PPO policies; ported to Isaac Lab, retrained 8 seeds.',
          ],
        },
        {
          title: 'Autonomous Cleaning Robot',
          right: 'NTU | Fall 2025',
          bullets: [
            'Integrated Raspberry Pi vision, ultrasonic/IMU sensing and Arduino C++ control via serial; team scored 113/120.',
          ],
        },
        {
          title: 'Wearable Basketball Shot Sensing System',
          right: 'NTU | Fall 2025',
          bullets: [
            'Independently built a 100 Hz wireless dual-IMU wearable with Arduino firmware, shot segmentation, feature extraction and a FastAPI/WebSocket live/replay dashboard; earned a course project award with a cash prize.',
          ],
        },
        {
          title: 'Amphibious Tracked Robot',
          right: 'NTU | Spring 2025',
          bullets: [
            'Led mechanical design and 3D-printed prototyping of a tracked robot with paddle-wheel conversion; the team placed 2nd overall, one of only two to finish all four terrain stages.',
          ],
        },
      ],
    },
  ] as { heading: string; entries: CvEntry[] }[],
  skills: [
    { label: 'Programming & Web', text: 'Python, C/C++, Java, Assembly, TypeScript/JavaScript, React' },
    {
      label: 'Robotics',
      text: 'ROS/ROS 2, motion planning, collision checking, forward/inverse kinematics, PID/PD control',
    },
    {
      label: 'AI & Perception',
      text: 'PyTorch, TensorFlow, NumPy, OpenCV, YOLO, reinforcement learning, sensor fusion, VLMs',
    },
    { label: 'Simulation', text: 'MuJoCo, Gazebo, CoppeliaSim, Isaac Gym, Isaac Lab, Gymnasium' },
    {
      label: 'Engineering Tools',
      text: 'Linux, Git, Docker, CI/CD, automated testing, Claude Code, Codex',
    },
    { label: 'Hardware & CAD', text: 'Raspberry Pi, Arduino, SolidWorks, 3D printing' },
    { label: 'Languages', text: 'Mandarin (native); English (IELTS Academic 7.0)' },
  ],
};
