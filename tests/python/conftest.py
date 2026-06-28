import os
import sys

# Make the in-browser python package importable by the test suite (it lives in
# public/python so Pyodide can fetch it at runtime).
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "public", "python"))
