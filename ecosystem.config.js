module.exports = {
  apps: [
    {
      name: 'ecommerce-backend',
      script: 'src/server.js',
      instances: 'max',       // Scales automatically to all available CPU cores
      exec_mode: 'cluster',   // Cluster mode for zero-downtime reloads
      watch: false,
      max_memory_restart: '1G',
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      env_development: {
        NODE_ENV: 'development',
        PORT: 5000,
      },
    },
  ],
};
