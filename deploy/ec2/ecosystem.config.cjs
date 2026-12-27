module.exports = {
  apps: [
    {
      name: "intelliview-backend",
      cwd: "/opt/intelliview-pro/backend",
      script: "src/app.js",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        PORT: 8000,
      },
      max_memory_restart: "768M",
      autorestart: true,
      watch: false,
      time: true,
      kill_timeout: 5000,
    },
  ],
};
