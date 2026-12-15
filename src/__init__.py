"""Paquete src de youtube-summarizer.

Sin efectos laterales al importar (M-P13): la carga del .env la hace
explícitamente cada punto de entrada (bot.main, daemon.start/
run_forever, pipeline.run_pipeline) llamando a config.load_env().
"""
